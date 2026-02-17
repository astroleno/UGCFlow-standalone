import React, { useState } from 'react';
import { AppState } from './types';
import { INITIAL_STATE, STEPS, getSteps } from './constants';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useToast } from './contexts/ToastContext';
import Step0_ProjectList from './components/steps/Step0_ProjectList';
import FissionInputStep from './components/steps/FissionInputStep';
import Step2_Evaluate from './components/steps/Step2_Evaluate';
import FissionResultStep from './components/steps/FissionResultStep';
import Step1_Upload from './components/steps/Step1_Upload';
import Step2_Analyze from './components/steps/Step2_Analyze';
import Step3_Persona from './components/steps/Step3_Persona';
import Step4_Story from './components/steps/Step4_Story';
import Step5_Grid from './components/steps/Step5_Grid';
import Step6_Frames from './components/steps/Step6_Frames';
import Step7_Video from './components/steps/Step7_Video';
import Step8_Draft from './components/steps/Step8_Draft';
import SD2_Step2_Content from './components/steps/sd2/SD2_Step2_Content';
import SD2_Step3_Strategy from './components/steps/sd2/SD2_Step3_Strategy';
import SD2_Step4_Storyboard from './components/steps/sd2/SD2_Step4_Storyboard';
import SD2_Step6_Export from './components/steps/sd2/SD2_Step6_Export';

/** 离开提示文案：当某步骤有任务进行中时，用户切换步骤前弹出确认 */
const LEAVING_CONFIRM_MSG = '正在处理中，离开可能看不到进度提示，是否继续？';

export default function App() {
  const [state, setState] = useLocalStorage<AppState>(INITIAL_STATE);
  const [loadingStep, setLoadingStep] = useState<number | null>(null);
  const { toast } = useToast();

  const updateState = (updates: Partial<AppState>) => {
    setState(updates);
  };

  const mode = state.workflowMode || 'seedance';
  const steps = getSteps(mode);
  const maxStep = mode === 'seedance' ? 3 : 8;

  const nextStep = () => {
    setState(prev => ({ ...prev, step: Math.min(prev.step + 1, maxStep) }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToStep = (step: number) => {
    setState(prev => ({ ...prev, step }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /**
   * 切换步骤时检查是否有任务进行中，有则 confirm 确认
   * @param targetStep 目标步骤
   */
  const handleStepClick = (targetStep: number) => {
    if (loadingStep != null && targetStep !== loadingStep) {
      if (!window.confirm(LEAVING_CONFIRM_MSG)) return;
    }
    goToStep(targetStep);
  };

  /** 步骤组件注册/注销任务进行中状态 */
  const onTaskInProgress = (inProgress: boolean) => {
    setLoadingStep(inProgress ? state.step : null);
  };

  /** 根据模式 + 步骤返回对应组件（裂变极速：3 步） */
  const getStepComponent = (m: typeof mode, s: number) => {
    if (m === 'seedance') {
      const C = { 1: FissionInputStep, 2: Step2_Evaluate, 3: FissionResultStep }[s];
      return C ? { Component: C, isSeedance: true } : null;
    }
    const C = {
      1: Step1_Upload,
      2: Step2_Analyze,
      3: Step3_Persona,
      4: Step4_Story,
      5: Step5_Grid,
      6: Step6_Frames,
      7: Step7_Video,
      8: Step8_Draft,
    }[s];
    return C ? { Component: C, isSeedance: false } : null;
  };

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-accent selection:text-white flex flex-col">
      {/* Header */}
      <header className="fixed top-0 w-full z-50 bg-background/90 backdrop-blur-sm border-b border-border">
        <div className="max-w-[1400px] mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-accent flex items-center justify-center">
              <span className="font-display font-bold text-xl text-white">U</span>
            </div>
            <div>
              <h1 className="text-xl font-display font-bold tracking-tight uppercase">UGC Flow</h1>
              <div className="flex items-center gap-2 text-[10px] text-muted-foreground font-mono uppercase tracking-widest">
                <span>v1.0</span>
                <span className="w-1 h-1 bg-accent rounded-full"></span>
                <span>{state.projectId ? `项目 ${state.projectId.slice(0, 8)}` : '新项目'}</span>
              </div>
            </div>
          </div>

          {/* Centered Step Title: 01. 上传与配置 一行式 */}
          {state.step > 0 && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <span className="text-lg font-display font-bold tracking-tight text-foreground">
                0{state.step}. {steps[state.step - 1]?.title}
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Navigation */}
      <nav className="fixed left-0 top-20 bottom-0 w-20 border-r border-border hidden lg:flex flex-col items-center py-12 z-40 bg-background">
        <div className="flex flex-col gap-8">
          <button
            onClick={() => handleStepClick(0)}
            className={`group relative flex items-center justify-center w-8 h-8 font-mono text-sm transition-all ${state.step === 0
              ? 'text-accent font-bold'
              : 'text-foreground hover:text-accent'
              }`}
            title="项目列表"
          >
            00
            {state.step === 0 && (
              <span className="absolute -right-6 top-1/2 -translate-y-1/2 w-8 h-[2px] bg-accent"></span>
            )}
          </button>
          {steps.map((s) => (
            <button
              key={s.id}
              onClick={() => handleStepClick(s.id)}
              className={`group relative flex items-center justify-center w-8 h-8 font-mono text-sm transition-all ${state.step === s.id
                ? 'text-accent font-bold'
                : 'text-foreground hover:text-accent'
                }`}
            >
              0{s.id}
              {state.step === s.id && (
                <span className="absolute -right-6 top-1/2 -translate-y-1/2 w-8 h-[2px] bg-accent"></span>
              )}
            </button>
          ))}
        </div>
      </nav>

      {/* Mobile Nav */}
      <div className="lg:hidden fixed top-20 w-full z-40 bg-background border-b border-border overflow-x-auto no-scrollbar py-4 px-6">
        <div className="flex gap-8 min-w-max">
          <button
            onClick={() => handleStepClick(0)}
            className={`text-sm font-mono transition-colors ${state.step === 0 ? 'text-accent border-b-2 border-accent pb-1' : 'text-muted-foreground'
              }`}
          >
            00. 项目列表
          </button>
          {steps.map((s) => (
            <button
              key={s.id}
              onClick={() => handleStepClick(s.id)}
              className={`text-sm font-mono transition-colors ${state.step === s.id ? 'text-accent border-b-2 border-accent pb-1' : 'text-muted-foreground'
                }`}
            >
              0{s.id}. {s.title}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 pt-24 lg:pt-24 pb-20 px-6 lg:pl-32 lg:pr-12 w-full">
        {state.step === 0 ? (
          <Step0_ProjectList
            state={state}
            updateState={updateState}
            onNext={nextStep}
            goToStep={goToStep}
          />
        ) : (
          <>
            {/* Title Removed from here */}

            {(() => {
              const stepInfo = getStepComponent(mode, state.step);
              if (!stepInfo) return null;
              const { Component } = stepInfo;
              const commonProps = {
                state,
                updateState,
                onNext: nextStep,
                onTaskInProgress,
                toast,
              };
              if (Component === FissionInputStep) {
                return <FissionInputStep {...commonProps} />;
              }
              if (Component === Step2_Evaluate) {
                return (
                  <Step2_Evaluate
                    state={state}
                    updateState={updateState}
                    onNext={nextStep}
                    goToStep={goToStep}
                  />
                );
              }
              if (Component === FissionResultStep) {
                return (
                  <FissionResultStep
                    state={state}
                    updateState={updateState}
                    onBack={() => goToStep(2)}
                  />
                );
              }
              if (Component === SD2_Step2_Content) {
                return <SD2_Step2_Content {...commonProps} />;
              }
              if (Component === SD2_Step3_Strategy) {
                return <SD2_Step3_Strategy {...commonProps} goToStep={goToStep} />;
              }
              if (Component === SD2_Step4_Storyboard) {
                return <SD2_Step4_Storyboard {...commonProps} />;
              }
              if (Component === SD2_Step6_Export) {
                return <SD2_Step6_Export state={state} updateState={updateState} />;
              }
              if (Component === Step8_Draft) {
                return <Step8_Draft state={state} updateState={updateState} />;
              }
              return (
                <Component
                  state={state}
                  updateState={updateState}
                  onNext={nextStep}
                  onTaskInProgress={onTaskInProgress}
                  toast={toast}
                />
              );
            })()}
          </>
        )}
      </main>
    </div>
  );
}
