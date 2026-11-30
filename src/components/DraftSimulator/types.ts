/** What to ask before the current draft view is left; null when nothing would be lost. */
export interface LeaveWarning {
  title: string;
  content: string;
}

export type ConfirmLeave = (action: () => void, okText: string) => void;
