/**
 * localStorage 持久化 Hook（方案 C 分离存储）
 *
 * 功能：
 * - 页面加载时从 localStorage 恢复状态
 * - 状态变更时自动保存到 localStorage
 * - 支持版本控制（schema 变更时迁移或清除旧数据）
 * - 使用 debounce 避免频繁写入（300ms）
 *
 * 存储策略（v4 方案 C）：
 * - classic / sd2 独立命名空间，切换模式互不覆盖
 * - productImage 只存路径，不存 base64
 * - videoTasks 只存 taskId 列表，恢复时重新查询状态
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { AppState, ClassicState, SD2State } from '../types';
import { DEFAULT_CLASSIC } from '../constants';

const STORAGE_KEY = 'ugcflow_state';
const CURRENT_VERSION = 4; // v4: 方案 C classic/sd2 分离存储

interface StoredState {
  version: number;
  data: Partial<AppState>;
  savedAt: number;
}

/**
 * 将旧版平铺结构迁移为 v4 的 classic/sd2 分离结构
 */
function migrateToV4(data: Record<string, unknown>): Partial<AppState> {
  if (data.classic && data.sd2) return data as Partial<AppState>;

  const classic: ClassicState = (data.classic as ClassicState) ?? {
    analysis: (data.analysis as ClassicState['analysis']) ?? null,
    persona: (data.persona as ClassicState['persona']) ?? null,
    personaImage: (data.personaImage as ClassicState['personaImage']) ?? null,
    personaImageApproved: (data.personaImageApproved as ClassicState['personaImageApproved']) ?? false,
    storyDesign: (data.storyDesign as ClassicState['storyDesign']) ?? null,
    storyApproved: (data.storyApproved as ClassicState['storyApproved']) ?? false,
    grid: (data.grid as ClassicState['grid']) ?? DEFAULT_CLASSIC.grid,
    gridApproved: (data.gridApproved as ClassicState['gridApproved']) ?? false,
    videoMode: (data.videoMode as ClassicState['videoMode']) ?? 'start_only',
    videoTasks: (data.videoTasks as ClassicState['videoTasks']) ?? [],
    videoTaskStates: (data.videoTaskStates as ClassicState['videoTaskStates']) ?? {},
    videoUrls: (data.videoUrls as ClassicState['videoUrls']) ?? [],
    videoPrompts: (data.videoPrompts as ClassicState['videoPrompts']) ?? {},
    draftPath: (data.draftPath as ClassicState['draftPath']) ?? null,
    exportStatus: (data.exportStatus as ClassicState['exportStatus']) ?? 'idle',
  };

  const sd2: SD2State = (data.sd2 as SD2State) ?? {};

  const {
    analysis,
    persona,
    personaImage,
    personaImageApproved,
    storyDesign,
    storyApproved,
    grid,
    gridApproved,
    videoMode,
    videoTasks,
    videoTaskStates,
    videoUrls,
    videoPrompts,
    draftPath,
    exportStatus,
    ...rest
  } = data;

  return { ...rest, classic, sd2 } as Partial<AppState>;
}

/**
 * 清理状态数据，只保留需要持久化的字段（v4 方案 C）
 */
function sanitizeState(state: AppState): Partial<AppState> {
  const sanitized: Partial<AppState> = {
    step: state.step,
    projectId: state.projectId,
    projectName: state.projectName,
    workflowMode: state.workflowMode,
    productName: state.productName,
    productInfo: state.productInfo,
    targetAudience: state.targetAudience,
    classic: state.classic ?? DEFAULT_CLASSIC,
    sd2: state.sd2 ?? {},
  };

  // productImage: 如果是 base64，转换为可恢复的 API 路径
  if (state.productImage) {
    if (state.productImage.startsWith('data:image')) {
      if (state.projectId) {
        sanitized.productImage = `/api/projects/${state.projectId}/product-image`;
      } else {
        sanitized.productImage = null;
      }
    } else if (state.projectId && state.productImage.includes(state.projectId)) {
      sanitized.productImage = `/api/projects/${state.projectId}/product-image`;
    } else {
      sanitized.productImage = state.productImage;
    }
  }

  // classic.videoTasks: 只保留 taskId 列表
  const classic = state.classic ?? DEFAULT_CLASSIC;
  if (classic.videoTasks && classic.videoTasks.length > 0) {
    sanitized.classic = {
      ...sanitized.classic!,
      videoTasks: classic.videoTasks.map((task) => ({
        taskId: task.taskId,
        status: task.status,
      })) as ClassicState['videoTasks'],
    };
  }

  return sanitized;
}

/**
 * 标准化 productImage 路径（兼容旧格式）
 */
function normalizeProductImagePath(data: Partial<AppState>): void {
  if (!data.productImage || !data.projectId) return;
  if (data.productImage.startsWith('data:image')) return;
  if (data.productImage !== `/api/projects/${data.projectId}/product-image`) {
    data.productImage = `/api/projects/${data.projectId}/product-image`;
  }
}

/**
 * 从 localStorage 恢复状态（支持 v3→v4 迁移）
 */
function loadFromStorage(): Partial<AppState> | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;

    const parsed: StoredState = JSON.parse(stored);

    if (parsed.version < CURRENT_VERSION) {
      // 旧版本：迁移到 v4 格式
      const migrated = migrateToV4(parsed.data as Record<string, unknown>);
      normalizeProductImagePath(migrated);
      return migrated;
    }

    if (parsed.version !== CURRENT_VERSION) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }

    const data = parsed.data;
    normalizeProductImagePath(data);
    return data;
  } catch (error) {
    console.error('Failed to load state from localStorage:', error);
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

/**
 * 保存状态到 localStorage
 */
function saveToStorage(data: Partial<AppState>): void {
  try {
    const sanitized = sanitizeState(data as AppState);
    const stored: StoredState = {
      version: CURRENT_VERSION,
      data: sanitized,
      savedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch (error) {
    console.error('Failed to save state to localStorage:', error);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      // 忽略
    }
  }
}

/**
 * useLocalStorage Hook
 *
 * @param initialState - 初始状态
 * @returns [state, setState] - 类似 useState，但会自动持久化
 */
export function useLocalStorage<T extends AppState>(
  initialState: T
): [T, (updates: Partial<T> | ((prev: T) => Partial<T>)) => void] {
  const [state, setState] = useState<T>(() => {
    const restored = loadFromStorage();
    if (restored) {
      return { ...initialState, ...restored } as T;
    }
    return initialState;
  });

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => saveToStorage(state), 300);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveToStorage(state);
      }
    };
  }, [state]);

  const updateState = useCallback((updates: Partial<T> | ((prev: T) => Partial<T>)) => {
    setState((prev) => {
      const next = typeof updates === 'function' ? updates(prev) : updates;
      return { ...prev, ...next };
    });
  }, []);

  return [state, updateState];
}
