"use client";

import { useEffect, useRef, useState } from "react";
import {
  computeExtendedThread,
  computeUnansweredCells,
  itemTagDisplay,
} from "../model";
import {
  SPEECHES,
  cellPlaceholder,
  stepIndexForSpeech,
  visibleSpeechIndices,
} from "../speeches";
import type { CellMark, RowData, Side, SpeakingOrder } from "../types";

export interface FlowSheetProps {
  sheet: Side;
  rows: readonly RowData[];
  speakingOrder: SpeakingOrder;
  currentStepIdx: number;
  activeSpeechIndex: number | null;
  focusMode: boolean;
  hidden: boolean;
  showHeading: boolean;
  focusItemRequest: { sheet: Side; rowId: number; speechIndex: number; itemId: number } | null;
  onFocusHandled: () => void;
  onSelectSpeechHeader: (speechIndex: number) => void;
  onUpdateItemText: (
    sheet: Side,
    rowId: number,
    speechIndex: number,
    itemId: number,
    text: string,
  ) => void;
  onAddItemAfter: (sheet: Side, rowId: number, speechIndex: number, afterItemId: number) => void;
  onRemoveItem: (sheet: Side, rowId: number, speechIndex: number, itemId: number) => void;
  onCycleItemTag: (sheet: Side, rowId: number, speechIndex: number, itemId: number) => void;
  onToggleItemMark: (
    sheet: Side,
    rowId: number,
    speechIndex: number,
    itemId: number,
    mark: Exclude<CellMark, "None">,
  ) => void;
  onReplyToItem: (sheet: Side, rowId: number, speechIndex: number, itemId: number) => void;
  onUnlinkReply: (sheet: Side, rowId: number, speechIndex: number, itemId: number) => void;
  onAddRow: (sheet: Side) => void;
  onDeleteRow: (sheet: Side, rowId: number) => void;
}

function itemDomId(sheet: Side, rowId: number, speechIndex: number, itemId: number): string {
  return `flow2-${sheet.toLowerCase()}-${rowId}-${speechIndex}-${itemId}`;
}

function markPrintLabel(mark: CellMark): string {
  if (mark === "Dropped") return " [💤 dropped]";
  if (mark === "Extended") return " [➜ extended]";
  if (mark === "Key") return " [⭐ key]";
  return "";
}

export function FlowSheet({
  sheet,
  rows,
  speakingOrder,
  currentStepIdx,
  activeSpeechIndex,
  focusMode,
  hidden,
  showHeading,
  focusItemRequest,
  onFocusHandled,
  onSelectSpeechHeader,
  onUpdateItemText,
  onAddItemAfter,
  onRemoveItem,
  onCycleItemTag,
  onToggleItemMark,
  onReplyToItem,
  onUnlinkReply,
  onAddRow,
  onDeleteRow,
}: FlowSheetProps) {
  const [armedDeleteRowId, setArmedDeleteRowId] = useState<number | null>(null);
  const [hoveredLinkPair, setHoveredLinkPair] = useState<{
    sourceId: number;
    replyId: number;
  } | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const visibleCols = visibleSpeechIndices(sheet, speakingOrder);
  const visibleColPosition = new Map<number, number>();
  visibleCols.forEach((speechIdx, pos) => {
    visibleColPosition.set(speechIdx, pos);
  });

  useEffect(() => {
    if (!focusItemRequest || focusItemRequest.sheet !== sheet) return;
    const id = itemDomId(
      sheet,
      focusItemRequest.rowId,
      focusItemRequest.speechIndex,
      focusItemRequest.itemId,
    );
    const el = document.getElementById(id) as HTMLTextAreaElement | null;
    if (el) {
      el.focus();
      const len = el.value.length;
      try {
        el.setSelectionRange(len, len);
      } catch {
        // ignore
      }
      onFocusHandled();
    }
  }, [focusItemRequest, onFocusHandled, sheet]);

  useEffect(() => {
    if (armedDeleteRowId === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setArmedDeleteRowId(null);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setArmedDeleteRowId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [armedDeleteRowId]);

  // Build item-id -> 1-based display number within its own cell for reply chips ("↳ #1 ✕")
  const itemDisplayNumberById = new Map<number, number>();
  for (const row of rows) {
    for (const cell of row.cells) {
      cell.items.forEach((it, idx) => {
        itemDisplayNumberById.set(it.id, idx + 1);
      });
    }
  }

  const sheetClass = sheet === "Pro" ? "sheet-pro" : "sheet-con";
  const wrapClass = `sheet-wrap ${sheetClass}${hidden ? " sheet-hidden" : ""}`;
  const gridTemplateColumns = `repeat(${visibleCols.length}, minmax(6.5rem, 1fr)) auto`;

  return (
    <div className={wrapClass}>
      {showHeading ? (
        <h3 className="sheet-heading">{sheet} flow</h3>
      ) : (
        <h2 className="print-only">{sheet} flow</h2>
      )}

      <div className="flow-scroll">
        <div
          className={`flow-grid sheet ${sheetClass}`}
          style={{ gridTemplateColumns }}
        >
          {SPEECHES.map((speech) => {
            const visPos = visibleColPosition.get(speech.index);
            const isHidden = visPos === undefined;
            const isCurrent = activeSpeechIndex === speech.index;
            const isDim = focusMode && !isCurrent;
            const gridCol = isHidden ? 1 : visPos + 1;
            const stepForHeader = stepIndexForSpeech(speakingOrder, speech.index);

            const cls = [
              "fh",
              "fh-click",
              speech.side === "Pro" ? "fh-pro" : "fh-con",
              isCurrent ? "fh-now" : "",
              isDim ? "fh-dim" : "",
              isHidden ? "fh-hidden" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <button
                key={`hdr-${speech.index}`}
                type="button"
                className={cls}
                style={{ gridColumn: gridCol, gridRow: 1 }}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Go to ${speech.name}`}
                onClick={() => onSelectSpeechHeader(stepForHeader)}
              >
                {!isHidden && visPos > 0 && (
                  <span className="fh-arrow" aria-hidden="true">
                    ➜
                  </span>
                )}
                {isCurrent && (
                  <span className="fh-badge no-print" aria-hidden="true">
                    ✏️ you are here
                  </span>
                )}
                <span className="fh-name">{speech.name}</span>
                <span className="fh-sub">{speech.minutes} min</span>
              </button>
            );
          })}

          {rows.map((row, rowIndex) => {
            const gridRow = rowIndex + 2;
            const thread = computeExtendedThread(row, visibleCols);
            const unanswered = computeUnansweredCells(
              row,
              sheet,
              visibleCols,
              currentStepIdx,
              speakingOrder,
            );
            const isDeleteArmed = armedDeleteRowId === row.id;

            return (
              <div key={`row-group-${row.id}`} style={{ display: "contents" }}>
                {SPEECHES.map((speech) => {
                  const visPos = visibleColPosition.get(speech.index);
                  const isHidden = visPos === undefined;
                  const gridCol = isHidden ? 1 : visPos + 1;
                  const cell = row.cells[speech.index];
                  const isCurrent = activeSpeechIndex === speech.index;
                  const isDim = focusMode && !isCurrent;
                  const isUnanswered = !isHidden && unanswered.has(speech.index);
                  const inThread =
                    !isHidden && thread !== null && visPos >= thread.start && visPos <= thread.end;
                  const isThreadStart = inThread && thread !== null && visPos === thread.start;
                  const isThreadEnd = inThread && thread !== null && visPos === thread.end;
                  const hasNextCol = !isHidden && visPos < visibleCols.length - 1;

                  const cellMarkClass =
                    cell.mark === "Dropped"
                      ? "cell-dropped"
                      : cell.mark === "Extended"
                        ? "cell-extended"
                        : cell.mark === "Key"
                          ? "cell-key"
                          : "";

                  const cellClasses = [
                    "cell",
                    isCurrent ? "cell-now" : "",
                    inThread ? "cell-thread" : "",
                    isThreadStart ? "cell-thread-start" : "",
                    isThreadEnd ? "cell-thread-end" : "",
                    cellMarkClass,
                    isUnanswered ? "cell-unanswered" : "",
                    isDim ? "cell-dim" : "",
                    isHidden ? "cell-hidden" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");

                  const placeholder = cellPlaceholder(sheet, speech.index, speakingOrder);

                  return (
                    <div
                      key={`cell-${row.id}-${speech.index}`}
                      className={cellClasses}
                      style={{ gridColumn: gridCol, gridRow }}
                    >
                      {!isHidden && visPos > 0 && (
                        <span className="cell-arrow" aria-hidden="true">
                          ➜
                        </span>
                      )}

                      {isUnanswered && (
                        <span className="unanswered-tag no-print">⚠️ Unanswered?</span>
                      )}

                      <div className="items">
                        {cell.items.map((item, itemIdx) => {
                          const num = itemIdx + 1;
                          const isLinkedHighlight =
                            hoveredLinkPair !== null &&
                            (hoveredLinkPair.sourceId === item.id ||
                              hoveredLinkPair.replyId === item.id);
                          const itemClasses = [
                            "item",
                            item.mark === "Dropped" ? "item-dropped" : "",
                            item.mark === "Extended" ? "item-extended" : "",
                            item.mark === "Key" ? "item-key" : "",
                            isLinkedHighlight ? "item-linked" : "",
                          ]
                            .filter(Boolean)
                            .join(" ");

                          const replySourceNum =
                            item.reply_to_id !== null
                              ? (itemDisplayNumberById.get(item.reply_to_id) ?? item.reply_to_id)
                              : null;

                          const printText =
                            item.text.trim().length > 0
                              ? `${itemTagDisplay(item.tag, num)}. ${item.text.trim()}${markPrintLabel(item.mark)}`
                              : "";

                          return (
                            <div
                              key={item.id}
                              className={itemClasses}
                              onMouseEnter={() => {
                                if (item.reply_to_id !== null) {
                                  setHoveredLinkPair({
                                    sourceId: item.reply_to_id,
                                    replyId: item.id,
                                  });
                                }
                              }}
                              onMouseLeave={() => {
                                if (
                                  hoveredLinkPair &&
                                  (hoveredLinkPair.replyId === item.id ||
                                    hoveredLinkPair.sourceId === item.id)
                                ) {
                                  setHoveredLinkPair(null);
                                }
                              }}
                            >
                              <button
                                type="button"
                                className="item-num no-print"
                                aria-label={`Tag for sub-point ${num} (number, turn, or weighing)`}
                                title="Tag: number / T turn / weighing (tap to cycle)"
                                onClick={() =>
                                  onCycleItemTag(sheet, row.id, speech.index, item.id)
                                }
                              >
                                {itemTagDisplay(item.tag, num)}
                              </button>

                              <div className="item-main">
                                <textarea
                                  id={itemDomId(sheet, row.id, speech.index, item.id)}
                                  className="item-input"
                                  rows={1}
                                  placeholder={itemIdx === 0 ? placeholder : ""}
                                  aria-label={`${speech.name}, ${sheet} argument ${rowIndex + 1}, sub-point ${num}`}
                                  value={item.text}
                                  onChange={(e) =>
                                    onUpdateItemText(
                                      sheet,
                                      row.id,
                                      speech.index,
                                      item.id,
                                      e.target.value,
                                    )
                                  }
                                  onKeyDown={(e) => {
                                    if (
                                      e.key === "Enter" &&
                                      !e.shiftKey &&
                                      !e.ctrlKey &&
                                      !e.metaKey &&
                                      !e.altKey
                                    ) {
                                      e.preventDefault();
                                      onAddItemAfter(sheet, row.id, speech.index, item.id);
                                      return;
                                    }
                                    if (
                                      e.key === "Backspace" &&
                                      item.text === "" &&
                                      cell.items.length > 1
                                    ) {
                                      e.preventDefault();
                                      onRemoveItem(sheet, row.id, speech.index, item.id);
                                      return;
                                    }
                                    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
                                      const lower = e.key.toLowerCase();
                                      if (lower === "d") {
                                        e.preventDefault();
                                        onToggleItemMark(
                                          sheet,
                                          row.id,
                                          speech.index,
                                          item.id,
                                          "Dropped",
                                        );
                                      } else if (lower === "e") {
                                        e.preventDefault();
                                        onToggleItemMark(
                                          sheet,
                                          row.id,
                                          speech.index,
                                          item.id,
                                          "Extended",
                                        );
                                      } else if (lower === "k") {
                                        e.preventDefault();
                                        onToggleItemMark(
                                          sheet,
                                          row.id,
                                          speech.index,
                                          item.id,
                                          "Key",
                                        );
                                      }
                                    }
                                  }}
                                />

                                {item.reply_to_id !== null && replySourceNum !== null && (
                                  <span className="reply-chip-wrap no-print">
                                    <button
                                      type="button"
                                      className="reply-chip"
                                      aria-label={`Reply to sub-point ${replySourceNum}; tap to unlink`}
                                      title="Answered sub-point; tap to unlink"
                                      onMouseEnter={() =>
                                        setHoveredLinkPair({
                                          sourceId: item.reply_to_id!,
                                          replyId: item.id,
                                        })
                                      }
                                      onMouseLeave={() => setHoveredLinkPair(null)}
                                      onClick={() =>
                                        onUnlinkReply(sheet, row.id, speech.index, item.id)
                                      }
                                    >
                                      ↳ #{replySourceNum} ✕
                                    </button>
                                  </span>
                                )}

                                <div className="item-print" aria-hidden="true">
                                  {printText}
                                </div>
                              </div>

                              <div className="item-tools no-print">
                                <div className="item-tools-group">
                                  <button
                                    type="button"
                                    className={`item-tool${item.mark === "Dropped" ? " item-tool-on" : ""}`}
                                    aria-pressed={item.mark === "Dropped"}
                                    aria-label={`Mark sub-point ${num} as dropped`}
                                    title="dropped (Ctrl+D/E/K)"
                                    onClick={() =>
                                      onToggleItemMark(
                                        sheet,
                                        row.id,
                                        speech.index,
                                        item.id,
                                        "Dropped",
                                      )
                                    }
                                  >
                                    💤<span className="item-tool-label">dropped</span>
                                  </button>
                                  <button
                                    type="button"
                                    className={`item-tool${item.mark === "Extended" ? " item-tool-on" : ""}`}
                                    aria-pressed={item.mark === "Extended"}
                                    aria-label={`Mark sub-point ${num} as extended`}
                                    title="extended (Ctrl+D/E/K)"
                                    onClick={() =>
                                      onToggleItemMark(
                                        sheet,
                                        row.id,
                                        speech.index,
                                        item.id,
                                        "Extended",
                                      )
                                    }
                                  >
                                    →<span className="item-tool-label">extended</span>
                                  </button>
                                  <button
                                    type="button"
                                    className={`item-tool${item.mark === "Key" ? " item-tool-on" : ""}`}
                                    aria-pressed={item.mark === "Key"}
                                    aria-label={`Mark sub-point ${num} as key`}
                                    title="key (Ctrl+D/E/K)"
                                    onClick={() =>
                                      onToggleItemMark(
                                        sheet,
                                        row.id,
                                        speech.index,
                                        item.id,
                                        "Key",
                                      )
                                    }
                                  >
                                    ⭐<span className="item-tool-label">key</span>
                                  </button>
                                </div>

                                <div className="item-tools-group item-tools-right">
                                  {hasNextCol && (
                                    <button
                                      type="button"
                                      className="item-tool reply-tool"
                                      aria-label={`Reply to sub-point ${num} in the next speech`}
                                      title="↳ Reply: start the answer in the next speech, linked to this sub-point"
                                      onClick={() =>
                                        onReplyToItem(sheet, row.id, speech.index, item.id)
                                      }
                                    >
                                      ↳<span className="item-tool-label">reply</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="item-tool item-tool-delete"
                                    disabled={cell.items.length <= 1}
                                    aria-label={`Remove sub-point ${num}`}
                                    title="Remove this sub-point (or Backspace on empty)"
                                    onClick={() =>
                                      onRemoveItem(sheet, row.id, speech.index, item.id)
                                    }
                                  >
                                    ✕
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                <div
                  className="row-del-wrap no-print"
                  style={{ gridColumn: visibleCols.length + 1, gridRow }}
                  ref={isDeleteArmed ? popoverRef : undefined}
                >
                  <button
                    type="button"
                    className={`row-del${isDeleteArmed ? " row-del-armed" : ""}`}
                    aria-label={`Delete ${sheet} argument ${rowIndex + 1} row`}
                    aria-expanded={isDeleteArmed}
                    aria-haspopup="dialog"
                    title="Delete this argument row"
                    onClick={() => setArmedDeleteRowId(isDeleteArmed ? null : row.id)}
                  >
                    −
                  </button>
                  {isDeleteArmed && (
                    <div
                      className="row-del-pop"
                      role="alertdialog"
                      aria-label={`Confirm deleting ${sheet} argument ${rowIndex + 1}`}
                    >
                      <span className="row-del-q">Delete this row?</span>
                      <div className="row-del-actions">
                        <button
                          type="button"
                          className="row-del-confirm"
                          onClick={() => {
                            onDeleteRow(sheet, row.id);
                            setArmedDeleteRowId(null);
                          }}
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          className="row-del-keep"
                          onClick={() => setArmedDeleteRowId(null)}
                        >
                          Keep
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        className="btn btn-main add-row no-print"
        onClick={() => onAddRow(sheet)}
      >
        ➕ Add an argument row
      </button>

      <p className="sheet-tip no-print">
        Tip: start a new row each time {sheet} says “our next contention is…”.
      </p>
    </div>
  );
}
