"use client"

import { useState, type ReactNode } from "react"
import { legalTermsStyles, type LegalVariant } from "legal-terms-privacy-policy/react"

/**
 * The chrome both legal pages share: the "Back to Home" link, the switch
 * between the full legal text and the plain-language summary, the title and
 * the revised date. Mirrors the page `LegalTermsPrivacyPolicy` renders in the
 * shared package (same classes, same switch); each page supplies its own title
 * and its own text for the two variants.
 */
export function LegalPage({
    title,
    lastRevisedDate,
    homeUrl,
    defaultVariant = "full",
    renderText,
}: {
    title: string
    lastRevisedDate: string
    homeUrl?: string
    defaultVariant?: LegalVariant
    renderText: (variant: LegalVariant) => ReactNode
}) {
    const [variant, setVariant] = useState<LegalVariant>(defaultVariant)
    const showingSummary = variant === "summary"

    return (
        <main className="legal-terms-page">
            <style>{legalTermsStyles}</style>

            <div className="legal-terms-header">
                {homeUrl ? (
                    <a href={homeUrl} className="legal-terms-back">
                        Back to Home
                    </a>
                ) : (
                    <span />
                )}
                <button
                    type="button"
                    className="legal-terms-switch"
                    onClick={() => setVariant(showingSummary ? "full" : "summary")}
                    aria-pressed={showingSummary}
                >
                    {showingSummary ? "Read the full legal text" : "Read the plain-language summary"}
                </button>
            </div>

            <h1>{title}</h1>
            <p>
                <strong>Revised Date: {lastRevisedDate}</strong>
            </p>

            {renderText(variant)}
        </main>
    )
}
