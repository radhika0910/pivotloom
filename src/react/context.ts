import { createContext, type ReactNode, useContext } from 'react';
import type { Zone } from '../core/types';
import type { IconName } from './icons';
import type { Pivot } from './usePivot';

/** What a slot for a chip receives. */
export interface ChipContext {
  field: string;
  label: string;
  /** `null` in the field list. */
  zone: Zone | null;
  /** The default content. Return it, wrap it or ignore it. */
  children: ReactNode;
}

export interface SharedUI {
  pivot: Pivot;
  classNames: ClassNames;
  icons: Partial<Record<IconName, ReactNode>>;
  renderChip?: (chip: ChipContext) => ReactNode;
}

/** Extra class names per part. They are added to the built-in ones. */
export interface ClassNames {
  root?: string;
  toolbar?: string;
  panel?: string;
  fieldList?: string;
  zone?: string;
  chip?: string;
  popover?: string;
  table?: string;
  header?: string;
  headerCell?: string;
  row?: string;
  rowHeader?: string;
  cell?: string;
  totalRow?: string;
}

export const PivotContext = createContext<SharedUI | null>(null);

export function useUI(): SharedUI {
  const ui = useContext(PivotContext);
  if (!ui) throw new Error('pivotloom: this component must be inside <PivotProvider>.');
  return ui;
}

/** The pivot of the nearest `<PivotProvider>` or `<PivotGrid>`. */
export const usePivotContext = (): Pivot => useUI().pivot;
