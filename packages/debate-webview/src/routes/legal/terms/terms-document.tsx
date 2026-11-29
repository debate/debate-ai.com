"use client"

import type { LegalVariant } from "legal-terms-privacy-policy/react"
import { LegalPage } from "../legal-page"
import { SchoolTrademarksSection } from "./school-trademarks"
import { TermsFullText, TermsSummary } from "./terms-text"

/**
 * The Terms of Service: the terms half of the shared document, plus Debate
 * AI's own school names, logos and trademarks section after it.
 */
export function TermsDocument({
    appName,
    contactEmail,
    lastRevisedDate,
    homeUrl,
    defaultVariant = "full",
}: {
    appName: string
    contactEmail: string
    lastRevisedDate: string
    homeUrl?: string
    defaultVariant?: LegalVariant
}) {
    return (
        <LegalPage
            title={`${appName} Terms of Service`}
            lastRevisedDate={lastRevisedDate}
            homeUrl={homeUrl}
            defaultVariant={defaultVariant}
            renderText={(variant) => (
                <>
                    {variant === "summary" ? (
                        <TermsSummary appName={appName} contactEmail={contactEmail} />
                    ) : (
                        <TermsFullText appName={appName} contactEmail={contactEmail} />
                    )}
                    <SchoolTrademarksSection appName={appName} variant={variant} />
                </>
            )}
        />
    )
}
