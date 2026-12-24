import React from 'react';
import {t} from '../shared/i18n.js';
import {priceFor,unwrapFence} from '../shared/ai-editing.js';
import {formulaAt,typeset} from '../shared/formulas.js';
import {diagramInstruction} from './ai-request.js';

export const templates = {
  prd:['产品需求文档','Product requirements: goal, audience, scenarios, scope, requirements and acceptance criteria.'],
  meeting:['会议纪要','Meeting notes: date, attendees, agenda, decisions, open questions, actions with owners and deadlines.'],
  api:['接口文档','API reference: method, path, authentication, parameters, request, response, error codes and examples.'],
  report:['工作周报','Weekly report: highlights, deliverables, risks, dependencies and next steps.'],
  design:['技术方案','Technical design: constraints, alternatives, architecture, data flow, rollout, rollback and tests.'],
  readme:['项目介绍','README: overview, features, prerequisites, installation, usage, configuration and license.'],
};
export const vision = {
  ocr:['图片转文字','Transcribe the image into Markdown in its original language. Preserve reading order, mark unclear text with [?].'],
  table:['图片转表格','Transcribe into a Markdown pipe table. Include a header and separator row. Escape pipes in cells. Use [?] for illegible cells.'],
  math:['图片转公式','Transcribe the equation into LaTeX. Output only display math in $$ delimiters.'],
  chart:['图片转 Mermaid',diagramInstruction+' Recreate the diagram in the supplied image.'],
};

export function normalizedResult(action,reply,markdown) {
  if (action === 'math') {
    const text = unwrapFence(unwrapFence(reply,'latex'),'tex').trim();
    const formula = formulaAt(text);
    const tex = formula?.raw === text ? formula.tex.trim() : text;
    const answer = '$$\n'+tex+'\n$$';
    const result = formulaAt(answer);
    if (!tex || tex.includes('```') || result?.raw !== answer) throw Error(t('模型响应不完整，请重试'));
    try { return {answer,math:typeset(result)}; }
    catch { throw Error(t('无法解析公式，请检查图片并重试')); }
  }
  const answer = ['ocr','table','format','template'].includes(action) ? unwrapFence(reply,'markdown') : reply;
  if (!answer.trim() || (action === 'table' && !markdown.parse(answer,{}).some(token => token.type === 'table_open'))) {
    throw Error(t('模型响应不完整，请重试'));
  }
  return {answer};
}

export function Usage({usage,profile}) {
  if (!usage) return null;
  const price = priceFor(usage,profile);
  return <small className="ai-usage" data-ai="usage">
    {usage.estimated && '≈ '}{t('输入 {input} · 输出 {output} Token',usage)}
    {price && ' · ≈ '+price}
    {usage.excludeImages && ' · '+t('未计图片')}
  </small>;
}

export function Review({issues,enabled,decide}) {
  if (!issues.length) return <p>{t('本次审阅未发现问题')}</p>;
  return <div className="ai-review">
    {issues.map((issue,i) => <article key={i}>
      <b>{issue.reason}</b>
      <div><del>{issue.original}</del></div>
      <div><ins>{issue.replacement || t('删除')}</ins></div>
      {issue.state ? <small>{t(issue.state === 'applied' ? '已采纳' : '已忽略')}</small> :
        <div className="ai-result-tools">
          {!issue.range && <small>{t('无法准确定位原文')}</small>}
          {issue.range && <button className="btn" data-ai="locate" disabled={!enabled}
            onClick={() => decide(issue,'locate')}>{t('定位原文')}</button>}
          <button className="btn" data-ai="dismiss" onClick={() => decide(issue,'dismiss')}>{t('忽略')}</button>
          {issue.range && <button className="btn primary" data-ai="apply" disabled={!enabled}
            onClick={() => decide(issue,'apply')}>{t('采纳')}</button>}
        </div>}
    </article>)}
  </div>;
}
