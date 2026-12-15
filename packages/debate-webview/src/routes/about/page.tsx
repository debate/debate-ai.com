import { DebateAiLogo } from "@debate-ai/icons/brand"
import {
    APP_LOGO_HEIGHT,
    APP_LOGO_WIDTH,
    APP_NAME,
} from "../../lib/config/site"

/** The open-source repository the About page invites contributions to. */
const ABOUT_REPO_URL = "https://github.com/debate/debate-ai.com"

/**
 * The About page, linked from the sidebar footer and homepage About menu.
 * Opening blurb on who builds Debate AI, then purpose, mission and values —
 * under the same logo-linked-home header as the privacy page.
 */
export default function AboutPage() {
    return (
        <div className="mx-auto max-w-2xl px-4 py-8">
            <div className="flex justify-center">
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
            <h1 className="mt-8 text-2xl font-semibold">About {APP_NAME}</h1>
            <p className="mt-4 leading-relaxed text-muted-foreground">
                {APP_NAME} was founded by former competitive debaters and AI
                technology researchers. The project is open source, and we
                welcome contributions on{" "}
                <a
                    href={ABOUT_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                >
                    GitHub
                </a>
                . With every card cut, round flowed and idea shared, {APP_NAME}{" "}
                keeps growing as a decentralized brain for the debate community.
            </p>

            <h2 className="mt-10 text-xl font-semibold">Purpose</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
                Give every debater — from novices cutting their first card to
                coaches running a squad — shared tools for research, prep,
                flowing and practice. Debate work should compound: evidence,
                outlines and round notes stay findable, remixable and useful to
                the next person who needs them, not locked in one laptop folder.
            </p>

            <h2 className="mt-10 text-xl font-semibold">Mission</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
                Build the open infrastructure of competitive debate: searchable
                evidence, live round workflows, practice against real and AI
                opponents, and a community that improves the corpus together.
                We aim for transparent reasoning — warrants you can check, cites
                you can open, and AI that shows its work — so better arguments
                win because they are stronger, not because they are hidden.
            </p>

            <h2 className="mt-10 text-xl font-semibold">Values</h2>
            <ul className="mt-3 list-disc space-y-3 pl-5 leading-relaxed text-muted-foreground">
                <li>
                    <span className="font-medium text-foreground">
                        Open by default.
                    </span>{" "}
                    The product is open source. Contributions, issues and forks
                    belong on{" "}
                    <a
                        href={ABOUT_REPO_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                    >
                        GitHub
                    </a>
                    .
                </li>
                <li>
                    <span className="font-medium text-foreground">
                        Community over gatekeeping.
                    </span>{" "}
                    High school and college debaters share the same platform.
                    Access to tools should not depend on who already has the
                    best files.
                </li>
                <li>
                    <span className="font-medium text-foreground">
                        Evidence you can verify.
                    </span>{" "}
                    Cards, cites and AI suggestions should lead back to sources.
                    Persuasion without accountability is not debate.
                </li>
                <li>
                    <span className="font-medium text-foreground">
                        Privacy for minors.
                    </span>{" "}
                    Many users are high-school students. Rosters, recordings and
                    round history are personal data — we treat them that way and
                    do not widen sharing by default.
                </li>
                <li>
                    <span className="font-medium text-foreground">
                        Crowdsourced improvement.
                    </span>{" "}
                    Every shared card, flow and idea should make the next round
                    sharper. The decentralized brain grows when the community
                    edits it.
                </li>
            </ul>
        </div>
    );
}
