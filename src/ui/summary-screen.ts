import type { SessionSummary } from '../domain/types';

export function renderSummaryScreen(summary: SessionSummary): string {
  const percent = Math.round(summary.accuracy * 100);
  const headline =
    summary.totalQuestions === 0
      ? 'Session ended'
      : percent >= 90
        ? 'Fantastic work! 🌟'
        : percent >= 70
          ? 'Great job! 🎉'
          : 'Good practice! 💪';

  const missed =
    summary.missedFacts.length === 0
      ? '<p class="summary-note">No missed facts — every fact landed. 🎯</p>'
      : `<h2>Facts to keep practicing</h2>
         <ul class="fact-list">
           ${summary.missedFacts
             .map((fact) => `<li>${fact.label} = <strong>${fact.correctAnswer}</strong></li>`)
             .join('')}
         </ul>`;

  const tableTimes =
    summary.tableAverages.length === 0
      ? ''
      : `<h2>Average time by table</h2>
         <ul class="fact-list">
           ${summary.tableAverages
             .map(
               (entry) =>
                 `<li>${entry.table}s <span class="fact-meta">(${(entry.averageResponseMs / 1000).toFixed(1)}s avg, ${entry.attempts} ${entry.attempts === 1 ? 'try' : 'tries'})</span></li>`,
             )
             .join('')}
         </ul>`;

  const slowest =
    summary.slowestFacts.length === 0
      ? ''
      : `<h2>Slowest facts</h2>
         <ul class="fact-list">
           ${summary.slowestFacts
             .map(
               (fact) =>
                 `<li>${fact.label} <span class="fact-meta">(${(fact.averageResponseMs / 1000).toFixed(1)}s avg)</span></li>`,
             )
             .join('')}
         </ul>`;

  return `
  <main class="screen summary-screen">
    <h1 class="app-title">${headline}</h1>
    <div class="summary-stats">
      <div class="stat"><span class="stat-value">${summary.correctCount}/${summary.totalQuestions}</span>
        <span class="stat-label">correct</span></div>
      <div class="stat"><span class="stat-value">${percent}%</span>
        <span class="stat-label">accuracy</span></div>
      <div class="stat"><span class="stat-value">${summary.assistedCount}</span>
        <span class="stat-label">with a hint</span></div>
      <div class="stat"><span class="stat-value">${(summary.averageResponseMs / 1000).toFixed(1)}s</span>
        <span class="stat-label">avg time</span></div>
    </div>
    ${missed}
    ${tableTimes}
    ${slowest}
    <div class="summary-actions">
      ${
        summary.missedFacts.length > 0
          ? '<button type="button" class="primary-button" data-action="retry-missed">Retry missed facts</button>'
          : ''
      }
      <button type="button" class="primary-button primary-button-secondary" data-action="new-session">New session</button>
    </div>
  </main>`;
}
