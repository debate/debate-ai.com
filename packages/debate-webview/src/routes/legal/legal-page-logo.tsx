import { DebateAiLogo } from "@debate-ai/icons/brand"
import { APP_LOGO_HEIGHT, APP_LOGO_WIDTH, APP_NAME } from "../../lib/config/site"

/**
 * The Debate AI logo, linked home, above a legal page. The shared legal
 * component has no logo slot, so each page renders it ahead of the document.
 */
export function LegalPageLogo() {
    return (
        <div className="flex justify-center px-4 pt-8">
            <a href="/" aria-label={`${APP_NAME} home`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    src={DebateAiLogo}
                    alt={APP_NAME}
                    width={APP_LOGO_WIDTH}
                    height={APP_LOGO_HEIGHT}
                    className="h-auto w-full max-w-[280px]"
                />
            </a>
        </div>
    )
}
