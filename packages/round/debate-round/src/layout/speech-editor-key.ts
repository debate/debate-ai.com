/**
 * @fileoverview Identity of the document shown in a speech editor pane
 * @module components/debate/flow/layout/speech-editor-key
 */

/** Where a speech editor is shown. */
export type SpeechEditorPane = "single" | "left" | "right" | "panel"

/**
 * Key naming the document a speech editor pane shows, used both as the React
 * key and as Debate Editor's `contentKey`. It includes the flow's id because
 * every flow of a format has the same speech names: with the speech name
 * alone, the engine took a second flow's 1AC for the first flow's and could
 * leave the first one's text on screen.
 */
export function speechEditorKey(pane: SpeechEditorPane, flowId: number | undefined, speechName: string): string {
  return `${pane}-${flowId ?? "none"}-${speechName}`
}
