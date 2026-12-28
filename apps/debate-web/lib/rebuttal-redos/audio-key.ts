/** Where a redo's recording is kept in the ROUND_RECORDINGS bucket. */
export const redoAudioKey = (redoId: string) => `rebuttal-redos/${redoId}/take`;
