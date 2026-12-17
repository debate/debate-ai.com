"use client"

import type { LegalVariant } from "legal-terms-privacy-policy/react"
import { LegalPage } from "../legal-page"
import { PrivacyFullText, PrivacySummary } from "./privacy-text"

/** The Privacy Policy: the privacy half of the shared document. */
export function PrivacyDocument({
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
            title={`${appName} Privacy Policy`}
            lastRevisedDate={lastRevisedDate}
            homeUrl={homeUrl}
            defaultVariant={defaultVariant}
            renderText={(variant) =>
                variant === "summary" ? (
                    <PrivacySummary appName={appName} contactEmail={contactEmail} />
                ) : (
                    <PrivacyFullText appName={appName} contactEmail={contactEmail} />
                )
            }
        />
    )
}
