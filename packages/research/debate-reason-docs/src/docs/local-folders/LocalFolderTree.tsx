"use client"

/**
 * The folders on this computer, listed under "My Personal Documents" in the
 * desktop app: each folder the user added is a root, opened to its real
 * sub-folders and files. Directories load as they are opened and the tree
 * follows the disk (`use-local-folders`). Removing a folder only unlinks it —
 * nothing here can change a file on disk.
 *
 * A file the editor can import opens in Debate Editor (as a copy; see
 * `lib/local-folders/open-file`), and any other opens in its default app.
 */

import { type ReactNode } from "react"
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  FolderIcon,
  FolderOpenIcon,
  HardDrive,
  Link2Off,
  Loader2,
  MoreHorizontal,
  Presentation,
  RefreshCw,
  Unlink,
} from "lucide-react"
import { cn } from "../../ui/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../ui/primitives/dropdown-menu"
import { fileKind, rowTooltip, type LocalFileKind, type LocalRow } from "../../lib/local-folders/tree"
import { isImportable } from "../../lib/local-folders/open-file"
import type { LocalFoldersApi } from "./use-local-folders"

const FILE_ICONS: Record<LocalFileKind, typeof FileIcon> = {
  document: FileText,
  pdf: FileText,
  sheet: FileSpreadsheet,
  slides: Presentation,
  image: FileImage,
  audio: FileAudio,
  video: FileVideo,
  code: FileCode,
  archive: FileArchive,
  text: FileText,
  other: FileIcon,
}

export interface LocalFolderTreeProps {
  folders: LocalFoldersApi
  /** A file row was clicked. */
  onOpenFile: (row: Extract<LocalRow, { kind: "file" }>) => void
  /** The file to open with the system's default app instead (right-click menu). */
  onOpenExternally: (row: Extract<LocalRow, { kind: "file" }>) => void
  className?: string
}

export function LocalFolderTree({ folders, onOpenFile, onOpenExternally, className }: LocalFolderTreeProps) {
  const { rows, hasFolders, showHidden, error } = folders

  const renderRow = (row: LocalRow): ReactNode => {
    const indent = { paddingLeft: 8 + row.depth * 16 }

    if (row.kind === "status") {
      return (
        <div
          key={row.key}
          className={cn(
            "flex items-center gap-1.5 py-1 pr-2 text-xs",
            row.status === "error" || row.status === "unavailable" ? "text-destructive" : "text-muted-foreground",
          )}
          style={{ paddingLeft: 8 + row.depth * 16 + 20 }}
          title={row.message}
        >
          {row.status === "loading" && <Loader2 className="h-3 w-3 animate-spin" />}
          {(row.status === "error" || row.status === "unavailable") && <AlertCircle className="h-3 w-3 shrink-0" />}
          <span className="truncate">{row.name}</span>
        </div>
      )
    }

    const isFolderRow = row.kind !== "file"
    const blocked = row.kind !== "root" && row.entry.blocked
    const open = row.kind !== "file" && row.open
    const FileKindIcon = FILE_ICONS[fileKind(row.name)]

    const activate = () => {
      if (blocked) return
      if (row.kind === "file") onOpenFile(row)
      else folders.toggle(row.id, row.path)
    }

    return (
      <div
        key={row.key}
        role="treeitem"
        aria-level={row.depth + 1}
        aria-expanded={isFolderRow ? open : undefined}
        aria-disabled={blocked || undefined}
        tabIndex={0}
        data-local-row={row.kind}
        title={rowTooltip(row)}
        className={cn(
          "group flex items-center gap-1 rounded-md py-1.5 pr-1 text-sm truncate",
          blocked ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-muted",
          row.kind === "root" && "font-medium",
        )}
        style={indent}
        onClick={activate}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            activate()
          } else if (isFolderRow && !blocked && event.key === "ArrowRight" && !open) {
            folders.toggle(row.id, row.path)
          } else if (isFolderRow && !blocked && event.key === "ArrowLeft" && open) {
            folders.toggle(row.id, row.path)
          }
        }}
      >
        {isFolderRow && !blocked ? (
          <span className="shrink-0 p-0.5 -ml-0.5">
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </span>
        ) : (
          <span className="w-4 shrink-0" />
        )}

        {row.kind === "root" ? (
          <HardDrive className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : row.kind === "dir" ? (
          blocked ? (
            <Link2Off className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : open ? (
            <FolderOpenIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <FolderIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          )
        ) : blocked ? (
          <Link2Off className="h-4 w-4 shrink-0 opacity-60" />
        ) : (
          <FileKindIcon className="h-4 w-4 shrink-0 opacity-60" />
        )}

        <span className="flex-1 truncate">{row.name}</span>

        {row.kind === "root" && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Actions for ${row.name}`}
                className="shrink-0 h-5 w-5 flex items-center justify-center rounded opacity-0 group-hover:opacity-100 hover:bg-accent data-[state=open]:opacity-100 focus-visible:opacity-100"
                onClick={(event) => event.stopPropagation()}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" onClick={(event) => event.stopPropagation()}>
              <DropdownMenuItem onClick={folders.refresh}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Refresh
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void folders.remove(row.id)}>
                <Unlink className="mr-2 h-4 w-4" />
                Remove from sidebar
              </DropdownMenuItem>
              <p className="px-2 py-1.5 text-xs text-muted-foreground">Your files on disk are not changed.</p>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {row.kind === "file" && !blocked && isImportable(row.name) && (
          <button
            type="button"
            aria-label={`Open ${row.name} in its default app`}
            title="Open in the default app"
            className="shrink-0 h-5 px-1 text-[10px] rounded opacity-0 group-hover:opacity-100 hover:bg-accent focus-visible:opacity-100"
            onClick={(event) => {
              event.stopPropagation()
              onOpenExternally(row)
            }}
          >
            Open with…
          </button>
        )}
      </div>
    )
  }

  return (
    <div className={cn("flex min-h-0 flex-col border-t border-border/60", className)} data-testid="local-folders">
      <div className="flex shrink-0 items-center gap-1 px-2 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="flex-1 truncate">On this computer</span>
        {hasFolders && (
          <>
            <button
              type="button"
              onClick={folders.refresh}
              title="Refresh local folders"
              aria-label="Refresh local folders"
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-muted hover:text-foreground"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => folders.setShowHidden(!showHidden)}
              title={showHidden ? "Hide hidden files" : "Show hidden files"}
              aria-label={showHidden ? "Hide hidden files" : "Show hidden files"}
              aria-pressed={showHidden}
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-muted hover:text-foreground"
            >
              {showHidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            </button>
          </>
        )}
      </div>
      <div role="tree" aria-label="Folders on this computer" className="min-h-0 flex-1 overflow-auto py-1">
        {hasFolders ? (
          rows.map(renderRow)
        ) : (
          <div className="px-3 py-2">
            <p className="text-xs text-muted-foreground">
              Show a folder from this computer here to browse and open its files. Your files stay where they are.
            </p>
            <button
              type="button"
              onClick={() => void folders.add()}
              disabled={folders.adding}
              className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-2 py-1 text-xs hover:bg-muted disabled:opacity-50"
            >
              {folders.adding ? <Loader2 className="h-3 w-3 animate-spin" /> : <HardDrive className="h-3 w-3" />}
              Add local folder…
            </button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="shrink-0 px-3 pb-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
