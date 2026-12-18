import type { ReactNode } from 'react';
import { useUI } from './context';
import { Icon } from './icons';
import { cx } from './utils';

export interface PivotToolbarProps {
  /** Shown on the left, before the record count. */
  title?: ReactNode;
  /** Buttons of your own, shown on the right. */
  children?: ReactNode;
  /** Name of the downloaded file. Set to `false` to leave the export button out. */
  csvFileName?: string | false;
  /** Adds a button that shows and hides the fields. */
  panel?: { isOpen: boolean; onToggle: () => void };
  className?: string;
}

export function PivotToolbar({
  title,
  children,
  csvFileName = 'pivot.csv',
  panel,
  className,
}: PivotToolbarProps) {
  const { pivot, classNames } = useUI();
  const { labels, result, engine, locale } = pivot;
  const all = engine.data.length;
  const shown = result.recordCount;

  const download = (name: string) => {
    // The byte order mark makes Excel read the file as UTF-8.
    const url = URL.createObjectURL(new Blob(['﻿', pivot.toCSV()], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={cx('pl-toolbar', classNames.toolbar, className)}>
      {title && <div className="pl-title">{title}</div>}
      <div className="pl-status" aria-live="polite">
        {labels.records(shown.toLocaleString(locale), all.toLocaleString(locale), shown !== all)}
      </div>
      <div className="pl-toolbar-actions">
        {children}
        <button type="button" className="pl-button" onClick={pivot.expandAll}>
          <Icon name="expand" />
          {labels.expandAll}
        </button>
        <button type="button" className="pl-button" onClick={pivot.collapseAll}>
          <Icon name="collapse" />
          {labels.collapseAll}
        </button>
        {csvFileName && (
          <button type="button" className="pl-button" onClick={() => download(csvFileName)}>
            <Icon name="download" />
            {labels.exportCsv}
          </button>
        )}
        {panel && (
          <button type="button" className="pl-button" aria-pressed={panel.isOpen} onClick={panel.onToggle}>
            <Icon name="fields" />
            {panel.isOpen ? labels.hideFields : labels.showFields}
          </button>
        )}
      </div>
    </div>
  );
}
