/**
 * 方案 C 分离存储：状态读取辅助函数
 *
 * 提供 getClassic / getSd2，确保组件安全读取 classic / sd2 命名空间
 * 避免 state.classic 或 state.sd2 为 undefined 时的空引用
 */

import { AppState, ClassicState, SD2State } from '../types';
import { DEFAULT_CLASSIC } from '../constants';

/** 获取经典模式状态（带默认值） */
export function getClassic(state: AppState): ClassicState {
  return state.classic ?? DEFAULT_CLASSIC;
}

/** 获取 Seedance 模式状态（带默认值） */
export function getSd2(state: AppState): SD2State {
  return state.sd2 ?? {};
}
