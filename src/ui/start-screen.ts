import type { OperationMode, SessionConfig } from '../domain/types';

function segmented<T extends string>(
  name: string,
  options: { value: T; label: string }[],
  selected: T,
): string {
  return `<div class="segmented" role="group" aria-label="${name}">
    ${options
      .map(
        (option) =>
          `<button type="button" class="segment ${option.value === selected ? 'segment-selected' : ''}"
             data-action="config-${name}" data-value="${option.value}"
             aria-pressed="${option.value === selected}">${option.label}</button>`,
      )
      .join('')}
  </div>`;
}

export function renderStartScreen(config: SessionConfig): string {
  const tables = Array.from({ length: 13 }, (_, n) => n);
  return `
  <main class="screen start-screen">
    <h1 class="app-title">Number Bank</h1>
    <p class="app-subtitle">Drag or tap numbers to build your answer.</p>

    <section class="config-block">
      <h2>Practice</h2>
      ${segmented<OperationMode>(
        'operation',
        [
          { value: 'multiply', label: '× Multiply' },
          { value: 'divide', label: '÷ Divide' },
          { value: 'mixed', label: 'Mixed' },
        ],
        config.operation,
      )}
    </section>

    <section class="config-block">
      <h2>Tables</h2>
      <div class="table-chips">
        ${tables
          .map((table) => {
            const selected = config.tables.includes(table);
            return `<button type="button" class="chip ${selected ? 'chip-selected' : ''}"
              data-action="config-table" data-value="${table}"
              aria-pressed="${selected}">${table}</button>`;
          })
          .join('')}
      </div>
    </section>

    <section class="config-block">
      <h2>Questions</h2>
      ${segmented(
        'length',
        [
          { value: '10', label: '10' },
          { value: '15', label: '15' },
          { value: '20', label: '20' },
        ],
        String(config.length),
      )}
    </section>

    <button type="button" class="primary-button" data-action="start"
      ${config.tables.length === 0 ? 'disabled' : ''}>Start</button>
    ${
      config.tables.length === 0
        ? '<p class="config-warning">Pick at least one table to start.</p>'
        : ''
    }

    <button type="button" class="quiet-button" data-action="toggle-sound">
      Sound: ${config.soundOn ? 'On 🔊' : 'Off 🔇'}
    </button>

    <p class="install-hint">
      Grown-ups: in Safari, tap Share → “Add to Home Screen” to install Number Bank
      like an app. It works offline after the first load.
    </p>
  </main>`;
}
