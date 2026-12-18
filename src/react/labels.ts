/** Every word the component shows. Override any of them to translate it. */
export interface Labels {
  fields: string;
  rows: string;
  columns: string;
  values: string;
  filters: string;
  searchFields: string;
  searchMembers: string;
  noFields: string;
  dropRows: string;
  dropColumns: string;
  dropValues: string;
  dropFilters: string;
  total: string;
  grandTotal: string;
  /** Name of a value, for example "Revenue (Sum)". */
  value: (field: string, aggregator: string) => string;
  records: (shown: string, all: string, filtered: boolean) => string;
  expandAll: string;
  collapseAll: string;
  exportCsv: string;
  hideFields: string;
  showFields: string;
  expand: string;
  collapse: string;
  showLevel: (field: string) => string;
  sortByValue: (value: string) => string;
  ascending: string;
  descending: string;
  aggregateBy: string;
  moveTo: string;
  moveUp: string;
  moveDown: string;
  filter: string;
  remove: (field: string) => string;
  removeItem: string;
  selectAll: string;
  selectNone: string;
  onlyMatches: string;
  from: string;
  to: string;
  clearFilter: string;
  filterCount: (count: number) => string;
  empty: string;
  noRecords: string;
}

export const defaultLabels: Labels = {
  fields: 'Fields',
  rows: 'Rows',
  columns: 'Columns',
  values: 'Values',
  filters: 'Filters',
  searchFields: 'Search fields',
  searchMembers: 'Search',
  noFields: 'No field matches',
  dropRows: 'Drop a field to group rows',
  dropColumns: 'Drop a field to split columns',
  dropValues: 'Drop a field to add it up',
  dropFilters: 'Drop a field to filter by it',
  total: 'Total',
  grandTotal: 'Grand total',
  value: (field, aggregator) => `${field} (${aggregator})`,
  records: (shown, all, filtered) => (filtered ? `${shown} of ${all} records` : `${all} records`),
  expandAll: 'Expand all',
  collapseAll: 'Collapse all',
  exportCsv: 'Export CSV',
  hideFields: 'Hide fields',
  showFields: 'Show fields',
  expand: 'Expand',
  collapse: 'Collapse',
  showLevel: (field) => `Open groups down to ${field}`,
  sortByValue: (value) => `Sort rows by ${value}`,
  ascending: 'Sort ascending',
  descending: 'Sort descending',
  aggregateBy: 'Summarise by',
  moveTo: 'Move to',
  moveUp: 'Move up',
  moveDown: 'Move down',
  filter: 'Filter…',
  remove: (field) => `Remove ${field}`,
  removeItem: 'Remove',
  selectAll: 'All',
  selectNone: 'None',
  onlyMatches: 'Only matches',
  from: 'From',
  to: 'To',
  clearFilter: 'Clear filter',
  filterCount: (count) => `${count} selected`,
  empty: 'Drop fields into Rows, Columns or Values to build the table.',
  noRecords: 'No record passes the filters.',
};
