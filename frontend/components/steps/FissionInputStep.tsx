import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { AppState } from '../../types';

interface FissionInputStepProps {
  state: AppState;
  updateState: (updates: Partial<AppState>) => void;
  onNext: () => void;
  onTaskInProgress?: (inProgress: boolean) => void;
  toast?: (message: string) => void;
}

function parseList(text: string): string[] {
  return text
    .split(/[\n,，；;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function FissionInputStep({
  state,
  updateState,
  onNext,
  onTaskInProgress,
  toast,
}: FissionInputStepProps) {
  const [productName, setProductName] = useState(state.productName || '');
  const [productInfo, setProductInfo] = useState(state.productInfo || '');
  const [targetAudience, setTargetAudience] = useState(state.targetAudience || '');
  const [audiencesText, setAudiencesText] = useState(state.targetAudience || '');
  const [scenesText, setScenesText] = useState('');
  const [tonesText, setTonesText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>(state.productImage || '');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(state.productImage || '');
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile, state.productImage]);

  const showToast = (message: string) => {
    if (toast) toast(message);
  };

  const handleStart = async () => {
    if (!state.projectId) {
      showToast('缺少项目 ID，请先回到项目列表创建项目。');
      return;
    }
    if (!selectedFile) {
      showToast('请先选择商品图片。');
      return;
    }

    const audiences = parseList(audiencesText || targetAudience);
    if (audiences.length === 0) {
      showToast('请至少填写一个客群。');
      return;
    }

    const scenes = parseList(scenesText);
    const tones = parseList(tonesText);

    setSubmitting(true);
    onTaskInProgress?.(true);
    try {
      await api.updateUserInput(state.projectId, {
        productName,
        productInfo,
        targetAudience,
        workflowMode: 'seedance',
      });

      const uploadResult = await api.upload(
        selectedFile,
        productInfo,
        targetAudience,
        state.projectName,
        state.projectId,
        'seedance',
        productName,
      );

      await api.startPipeline(state.projectId, {
        audiences,
        scenes: scenes.length > 0 ? scenes : [null],
        tones: tones.length > 0 ? tones : [null],
        templateIds: [null],
        platforms: [''],
        regions: [''],
      });

      updateState({
        productName,
        productInfo,
        targetAudience,
        productImage: uploadResult.imageBase64 || uploadResult.imageUrl || state.productImage,
      });
      showToast('裂变任务已启动，进入评估页。');
      onNext();
    } catch (error) {
      const message = error instanceof Error ? error.message : '启动裂变失败';
      showToast(message);
    } finally {
      setSubmitting(false);
      onTaskInProgress?.(false);
    }
  };

  return (
    <section className="max-w-5xl mx-auto py-8">
      <div className="border border-border bg-white p-6 shadow-sm space-y-5">
        <h2 className="text-2xl font-bold tracking-tight">上传与配置</h2>
        <p className="text-sm text-muted-foreground">
          上传商品图并填写裂变配置，系统会立即启动变体 Pipeline。
        </p>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-2 text-sm">
            <span>商品名称</span>
            <input
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              className="h-10 px-3 border border-border bg-background"
              placeholder="例如：便携榨汁杯"
            />
          </label>
          <label className="flex flex-col gap-2 text-sm">
            <span>目标客群描述</span>
            <input
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="h-10 px-3 border border-border bg-background"
              placeholder="例如：通勤白领、健身人群"
            />
          </label>
        </div>

        <label className="flex flex-col gap-2 text-sm">
          <span>商品介绍</span>
          <textarea
            value={productInfo}
            onChange={(e) => setProductInfo(e.target.value)}
            className="min-h-24 p-3 border border-border bg-background"
            placeholder="填写产品卖点、使用场景、材质等信息"
          />
        </label>

        <div className="grid gap-4 md:grid-cols-3">
          <label className="flex flex-col gap-2 text-sm">
            <span>客群列表（逗号或换行）</span>
            <textarea
              value={audiencesText}
              onChange={(e) => setAudiencesText(e.target.value)}
              className="min-h-24 p-3 border border-border bg-background"
              placeholder="宝妈&#10;健身人群"
            />
          </label>
          <label className="flex flex-col gap-2 text-sm">
            <span>场景列表（可选）</span>
            <textarea
              value={scenesText}
              onChange={(e) => setScenesText(e.target.value)}
              className="min-h-24 p-3 border border-border bg-background"
              placeholder="办公室&#10;通勤路上"
            />
          </label>
          <label className="flex flex-col gap-2 text-sm">
            <span>调性列表（可选）</span>
            <textarea
              value={tonesText}
              onChange={(e) => setTonesText(e.target.value)}
              className="min-h-24 p-3 border border-border bg-background"
              placeholder="专业&#10;轻松"
            />
          </label>
        </div>

        <div className="space-y-2">
          <label className="block text-sm">商品图片</label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="block text-sm"
          />
          {previewUrl && (
            <img
              src={previewUrl}
              alt="商品图预览"
              className="mt-2 w-40 h-40 object-cover border border-border bg-white"
            />
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleStart}
            disabled={submitting}
            className="h-10 px-5 bg-accent text-white text-sm font-semibold disabled:opacity-50"
          >
            {submitting ? '启动中...' : '启动裂变并进入评估'}
          </button>
          <button
            type="button"
            onClick={() => updateState({ step: 0 })}
            className="h-10 px-5 border border-border text-sm"
          >
            返回项目列表
          </button>
        </div>
      </div>
    </section>
  );
}
