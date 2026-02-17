import React from 'react';

type StepPlaceholderProps = {
  title: string;
};

export function StepPlaceholder({ title }: StepPlaceholderProps) {
  return (
    <section className="max-w-4xl mx-auto py-12">
      <div className="border border-border bg-white p-8 shadow-sm">
        <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
        <p className="mt-3 text-sm text-muted-foreground">
          该步骤前端模块暂未接入当前仓库，不包含任何 mock 数据。
        </p>
      </div>
    </section>
  );
}
