// @vitest-environment jsdom
/**
 * Collaboration UI: contact picker/list, identity rows, join/rejoin/consent
 * dialogs, session and invite chips, the share button and the share sheet.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const desk = vi.hoisted(() => ({ on: true }));
vi.mock("../src/lib/update/adapter", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isDesktop: () => desk.on,
}));

const cmd = vi.hoisted(() => ({ executeCommand: vi.fn() }));
vi.mock("../src/lib/commands/commands", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    executeCommand: cmd.executeCommand,
}));

const rt = vi.hoisted(() => ({
    disconnectPeer: vi.fn(async () => {}),
    endSession: vi.fn(async () => {}),
}));
vi.mock("../src/lib/collab/runtime", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...rt,
}));

const inbox = vi.hoisted(() => ({ acceptInvite: vi.fn(async () => {}) }));
vi.mock("../src/lib/collab/inbox", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...inbox,
}));

const machine = vi.hoisted(() => ({
    machineName: vi.fn(async () => "my-laptop"),
    myEndpointId: vi.fn(async (): Promise<string | null> => "a".repeat(64)),
}));
vi.mock("../src/lib/collab/machineName", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...machine,
}));

const clip = vi.hoisted(() => ({ copyText: vi.fn(async () => true), selectNode: vi.fn() }));
vi.mock("../src/lib/clipboard", () => clip);

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import ConsentDialog from "../src/components/collab/dialogs/ConsentDialog";
import ContactPickerDialog from "../src/components/collab/dialogs/ContactPickerDialog";
import JoinDialog from "../src/components/collab/dialogs/JoinDialog";
import RejoinDialog from "../src/components/collab/dialogs/RejoinDialog";
import ContactList from "../src/components/collab/contacts/ContactList";
import DisplayNameRow from "../src/components/collab/contacts/DisplayNameRow";
import MyEndpointId from "../src/components/collab/contacts/MyEndpointId";
import InviteChip from "../src/components/collab/share/InviteChip";
import SessionChip from "../src/components/collab/share/SessionChip";
import ShareButton from "../src/components/collab/share/ShareButton";
import ShareSheet from "../src/components/collab/share/ShareSheet";
import { makeFlowRound } from "../src/lib/model/flow";
import { useCollabConsent } from "../src/lib/store/useCollabConsent";
import { useCollabStore } from "../src/lib/store/useCollabStore";
import { chooseContact, useContactPicker } from "../src/lib/store/useContactPicker";
import { useFlowStore } from "../src/lib/store/useFlowStore";
import { askForCode, useJoinDialog } from "../src/lib/store/useJoinDialog";
import { askToRejoin, useRejoinDialog } from "../src/lib/store/useRejoinDialog";
import {
    closeShareSheet,
    openShareSheet,
    showShareCode,
    showShareFailure,
    showShareGuest,
} from "../src/lib/store/useShareSheet";
import { useSidebarPopup } from "../src/lib/store/useSidebarPopup";

import { click, flush, key, mount, typeInto, type Mounted } from "./helpers/mount";

const A = "a".repeat(64);
const B = "b".repeat(64);

let mounted: Mounted | undefined;
const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const all = (id: string) => Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
const must = (id: string) => {
    const el = $(id);
    if (!el) throw new Error(`missing ${id}`);
    return el;
};
const input = (id: string) => must(id) as HTMLInputElement;
const state = () => useFlowStore.getState();

beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    desk.on = true;
    machine.myEndpointId.mockResolvedValue(A);
    useFlowStore.setState(useFlowStore.getInitialState(), true);
    useCollabStore.getState().reset();
    useCollabStore.setState({ endpointId: null });
    useSidebarPopup.setState({ open: null });
    useCollabConsent.setState({ open: false });
    useJoinDialog.setState({ open: false });
    useRejoinDialog.setState({ open: false, ask: null });
    useContactPicker.setState({ contacts: null, resolve: null, role: "editor" });
    closeShareSheet();
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("ContactPickerDialog", () => {
    it("picks a partner and resolves the waiting request", async () => {
        mounted = await mount(<ContactPickerDialog />);
        let chosen: string | null | undefined;
        await flush(() => {
            void chooseContact({ [A]: { name: "Sam" }, [B]: { name: "Riley" } }, "viewer").then((v) => (chosen = v));
        });
        expect(must("contact-picker").textContent).toContain("Invite a partner to view");
        await click(must(`contact-pick-${B}`));
        await flush();
        expect(chosen).toBe(B);
        expect($("contact-picker")).toBeNull();
    });

    it("titles an editor grant and cancels on Escape", async () => {
        mounted = await mount(<ContactPickerDialog />);
        let chosen: string | null | undefined;
        await flush(() => {
            void chooseContact({ [A]: { name: "Sam" } }, "editor").then((v) => (chosen = v));
        });
        expect(must("contact-picker").textContent).toContain("Invite a partner to edit");
        expect(must(`contact-pick-${A}`).getAttribute("aria-label")).toBe("Invite Sam to edit");
        await key(must("contact-picker"), { key: "Escape" });
        await flush();
        expect(chosen).toBeNull();
    });

    it("moves a keyboard cursor with the arrows, wrapping both ways, and ignores modified arrows", async () => {
        mounted = await mount(<ContactPickerDialog />);
        await flush(() => {
            void chooseContact({ [A]: { name: "Sam" }, [B]: { name: "Riley" } }, "editor");
        });
        const group = document.querySelector<HTMLElement>("[role=group]")!;
        await key(group, { key: "ArrowDown" });
        expect(document.activeElement).toBe(must(`contact-pick-${A}`));
        await key(group, { key: "ArrowDown" });
        expect(document.activeElement).toBe(must(`contact-pick-${B}`));
        await key(group, { key: "ArrowDown" });
        expect(document.activeElement).toBe(must(`contact-pick-${A}`));
        await key(group, { key: "ArrowUp" });
        expect(document.activeElement).toBe(must(`contact-pick-${B}`));
        await key(group, { key: "ArrowUp", ctrlKey: true });
        expect(document.activeElement).toBe(must(`contact-pick-${B}`));
    });

    it("hovering a row puts the cursor (and focus) on it", async () => {
        mounted = await mount(<ContactPickerDialog />);
        await flush(() => {
            void chooseContact({ [A]: { name: "Sam" }, [B]: { name: "Riley" } }, "editor");
        });
        await flush(() => {
            must(`contact-pick-${B}`).dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
        });
        expect(document.activeElement).toBe(must(`contact-pick-${B}`));
    });

    it("starts upward navigation on the last row", async () => {
        mounted = await mount(<ContactPickerDialog />);
        await flush(() => {
            void chooseContact({ [A]: { name: "Sam" }, [B]: { name: "Riley" } }, "editor");
        });
        await key(document.querySelector<HTMLElement>("[role=group]")!, { key: "ArrowUp" });
        expect(document.activeElement).toBe(must(`contact-pick-${B}`));
    });

    it("settles a pending request as a cancel when it leaves the tree", async () => {
        mounted = await mount(<ContactPickerDialog />);
        let chosen: string | null | undefined;
        await flush(() => {
            void chooseContact({ [A]: { name: "Sam" } }, "editor").then((v) => (chosen = v));
        });
        await mounted.unmount();
        mounted = undefined;
        await flush();
        expect(chosen).toBeNull();
    });
});

describe("ContactList", () => {
    it("shows an empty hint and a disabled Add button", async () => {
        mounted = await mount(<ContactList />);
        expect($("contact-list-empty")).not.toBeNull();
        expect(input("add-contact-save")).toHaveProperty("disabled", true);
    });

    it("validates the pasted ID and the name before enabling Add", async () => {
        mounted = await mount(<ContactList />);
        await typeInto(input("add-contact-id"), "not-an-id");
        expect($("add-contact-error")).not.toBeNull();
        await typeInto(input("add-contact-id"), B);
        await typeInto(input("add-contact-name"), "   ");
        expect($("add-contact-error")).toBeNull();
        expect(input("add-contact-save")).toHaveProperty("disabled", true);
        await typeInto(input("add-contact-name"), "Riley");
        expect(input("add-contact-save")).toHaveProperty("disabled", false);
    });

    it("adds a contact on click or Enter and clears the form", async () => {
        mounted = await mount(<ContactList />);
        await typeInto(input("add-contact-id"), ` ${B} `);
        await typeInto(input("add-contact-name"), " Riley ");
        await click(must("add-contact-save"));
        expect(state().contacts[B]).toMatchObject({ name: "Riley" });
        expect(input("add-contact-id").value).toBe("");
        expect(must(`contact-row-${B}`)).not.toBeNull();

        await typeInto(input("add-contact-id"), "c".repeat(64));
        await typeInto(input("add-contact-name"), "Kim");
        await key(must("add-contact-name"), { key: "Enter" });
        expect(state().contacts["c".repeat(64)]).toMatchObject({ name: "Kim" });
    });

    it("refuses an ID that is already saved and says whose it is", async () => {
        await flush(() => state().setContacts({ [A]: { name: "Sam" } }));
        mounted = await mount(<ContactList />);
        await typeInto(input("add-contact-id"), A);
        await typeInto(input("add-contact-name"), "Other");
        expect(must("add-contact-known").textContent).toContain("Sam is already saved");
        expect(input("add-contact-save")).toHaveProperty("disabled", true);
        await key(must("add-contact-id"), { key: "Enter" });
        expect(state().contacts[A].name).toBe("Sam");
    });

    it("renames and removes saved contacts, restoring a short id for an emptied name", async () => {
        await flush(() => state().setContacts({ [A]: { name: "Sam" } }));
        mounted = await mount(<ContactList />);
        await typeInto(input(`contact-name-${A}`), "Samantha");
        expect(state().contacts[A].name).toBe("Samantha");

        await typeInto(input(`contact-name-${A}`), "");
        await flush(() => {
            input(`contact-name-${A}`).dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        });
        expect(state().contacts[A].name).toBe(A.slice(0, 8));

        await click(must(`contact-remove-${A}`));
        expect(state().contacts[A]).toBeUndefined();
        expect($("contact-list-empty")).not.toBeNull();
    });

    it("leaves a non-empty name alone on blur", async () => {
        await flush(() => state().setContacts({ [A]: { name: "Sam" } }));
        mounted = await mount(<ContactList />);
        await flush(() => {
            input(`contact-name-${A}`).dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        });
        expect(state().contacts[A].name).toBe("Sam");
    });
});

describe("DisplayNameRow and MyEndpointId", () => {
    it("shows the machine name as a placeholder and saves what is typed", async () => {
        mounted = await mount(<DisplayNameRow />);
        await flush();
        expect(input("collab-name").placeholder).toBe("my-laptop");
        await typeInto(input("collab-name"), "Alex");
        expect(state().collabName).toBe("Alex");
    });

    it("learns the endpoint id and copies it", async () => {
        mounted = await mount(<MyEndpointId />);
        await flush();
        expect(must("my-id").textContent).toBe(A);
        expect(useCollabStore.getState().endpointId).toBe(A);
        await click(must("my-id-copy"));
        expect(clip.copyText).toHaveBeenCalledWith(A);
        expect(toast.success).toHaveBeenCalledWith("Your ID is copied.");
    });

    it("selects the id for a manual copy when the clipboard refuses", async () => {
        clip.copyText.mockResolvedValueOnce(false);
        mounted = await mount(<MyEndpointId />);
        await flush();
        await click(must("my-id-copy"));
        expect(clip.selectNode).toHaveBeenCalledWith(must("my-id"));
        expect(toast.error).toHaveBeenCalled();
    });

    it("keeps Copy disabled while there is no identity", async () => {
        machine.myEndpointId.mockResolvedValue(null);
        mounted = await mount(<MyEndpointId />);
        await flush();
        expect(must("my-id").textContent).toContain("Reading your identity");
        expect(input("my-id-copy")).toHaveProperty("disabled", true);
        await click(must("my-id-copy"));
        expect(clip.copyText).not.toHaveBeenCalled();
    });
});

describe("JoinDialog", () => {
    it("takes a code in any case and submits it bare", async () => {
        mounted = await mount(<JoinDialog />);
        const asked = askForCode();
        await flush();
        expect(input("join-code-submit")).toHaveProperty("disabled", true);
        await typeInto(input("join-code-field"), "k7qm-3xpv");
        expect(input("join-code-submit")).toHaveProperty("disabled", false);
        await click(must("join-code-submit"));
        expect(await asked).toBe("K7QM3XPV");
        expect($("join-code-field")).toBeNull();
    });

    it("does not submit a half-typed code and cancels on Escape", async () => {
        mounted = await mount(<JoinDialog />);
        const asked = askForCode();
        await flush();
        await typeInto(input("join-code-field"), "K7QM");
        await flush(() => {
            must("join-code-field").closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        });
        expect(useJoinDialog.getState().open).toBe(true);
        await key(document.querySelector("[role=dialog]")!, { key: "Escape" });
        expect(await asked).toBeNull();
    });

    it("cancels a pending ask when unmounted", async () => {
        mounted = await mount(<JoinDialog />);
        const asked = askForCode();
        await flush();
        await mounted.unmount();
        mounted = undefined;
        expect(await asked).toBeNull();
    });
});

describe("RejoinDialog", () => {
    it("names the saved contact and grants on Add", async () => {
        await flush(() => state().setContacts({ [A]: { name: "Sam" } }));
        mounted = await mount(<RejoinDialog />);
        const answer = askToRejoin({ round: "TOC Finals", endpointId: A });
        await flush();
        const dialog = must("rejoin-dialog");
        expect(dialog.textContent).toContain("TOC Finals");
        expect(must("rejoin-add").textContent).toBe("Add Sam");
        await click(must("rejoin-add"));
        expect(await answer).toBe(true);
    });

    it("falls back to a short id for an unknown peer and cancels without granting", async () => {
        mounted = await mount(<RejoinDialog />);
        const answer = askToRejoin({ round: "R", endpointId: B });
        await flush();
        expect(must("rejoin-add").textContent).toBe(`Add ${B.slice(0, 8)}`);
        await click(must("rejoin-cancel"));
        expect(await answer).toBe(false);
    });

    it("treats Escape as a refusal", async () => {
        mounted = await mount(<RejoinDialog />);
        const answer = askToRejoin({ round: "R", endpointId: B });
        await flush();
        await key(must("rejoin-dialog"), { key: "Escape" });
        expect(await answer).toBe(false);
        expect(useRejoinDialog.getState().open).toBe(false);
    });

    it("treats leaving the tree as a refusal", async () => {
        mounted = await mount(<RejoinDialog />);
        const answer = askToRejoin({ round: "R", endpointId: B });
        await flush();
        await mounted.unmount();
        mounted = undefined;
        expect(await answer).toBe(false);
    });
});

describe("ConsentDialog", () => {
    it("answers yes and no", async () => {
        const answer = vi.fn();
        useCollabConsent.setState({ answer, open: true } as never);
        mounted = await mount(<ConsentDialog />);
        await click(must("collab-consent-yes"));
        expect(answer).toHaveBeenCalledWith(true);
        await click(must("collab-consent-no"));
        expect(answer).toHaveBeenLastCalledWith(false);
    });

    it("Escape closes the question", async () => {
        const close = vi.fn(() => useCollabConsent.setState({ open: false }));
        useCollabConsent.setState({ close, open: true } as never);
        mounted = await mount(<ConsentDialog />);
        await key(must("collab-consent"), { key: "Escape" });
        expect(close).toHaveBeenCalled();
        expect($("collab-consent")).toBeNull();
    });

    it("closes on leaving the tree", async () => {
        const close = vi.fn();
        useCollabConsent.setState({ close, open: true } as never);
        mounted = await mount(<ConsentDialog />);
        await mounted.unmount();
        mounted = undefined;
        expect(close).toHaveBeenCalled();
    });
});

describe("SessionChip", () => {
    it("renders nothing while there is no session", async () => {
        mounted = await mount(<SessionChip />);
        expect($("collab-chip")).toBeNull();
    });

    it("summarizes the round and expands into peers and pending partners", async () => {
        await flush(() => {
            useCollabStore.getState().setStatus("connected");
            useCollabStore.getState().setPeers([{ endpointId: A, name: "Sam", role: "viewer", connectionType: "relayed" }]);
            useCollabStore.getState().setPending([{ endpointId: B, name: "Riley", unreachable: true }]);
        });
        mounted = await mount(<SessionChip />);
        const chip = must("collab-chip");
        expect(chip.textContent).toContain("Connected to Sam, relayed, waiting for 1 more");
        expect(chip.getAttribute("aria-expanded")).toBe("false");
        await click(chip);
        expect(must("collab-peer-role").textContent).toBe("view");
        expect(must("collab-peer-connection").textContent).toBe("relayed");
        expect(must("collab-pending-row").textContent).toContain("Can't reach Riley");
        await click(chip);
        expect($("collab-chip-peers")).toBeNull();
    });

    it("explains an empty room and a viewer's read-only role", async () => {
        await flush(() => {
            useCollabStore.getState().setStatus("connecting");
            useCollabStore.getState().setSelfRole("viewer");
        });
        mounted = await mount(<SessionChip />);
        expect(must("collab-chip").textContent).toContain("Waiting to be joined");
        await click(must("collab-chip"));
        expect(must("collab-chip-peers").textContent).toContain("No peers connected.");
        expect($("collab-self-role")).not.toBeNull();
    });

    it("disconnects one peer from the panel", async () => {
        await flush(() => {
            useCollabStore.getState().setStatus("connected");
            useCollabStore.getState().setPeers([{ endpointId: A, name: "Sam", role: "editor", connectionType: "direct" }]);
        });
        mounted = await mount(<SessionChip />);
        await click(must("collab-chip"));
        expect(must("collab-peer-disconnect").getAttribute("aria-label")).toBe("Disconnect Sam");
        await click(must("collab-peer-disconnect"));
        expect(rt.disconnectPeer).toHaveBeenCalledWith(A);
    });

    it("ends the session from the panel and collapses when the session ends", async () => {
        await flush(() => useCollabStore.getState().setStatus("connected"));
        mounted = await mount(<SessionChip />);
        await click(must("collab-chip"));
        await click(must("collab-end-session"));
        expect(rt.endSession).toHaveBeenCalledTimes(1);
        await flush(() => useCollabStore.getState().setStatus("off"));
        expect($("collab-chip")).toBeNull();
        expect(useSidebarPopup.getState().open).toBeNull();
    });

    it("releases its popup slot when it unmounts", async () => {
        await flush(() => useCollabStore.getState().setStatus("connected"));
        mounted = await mount(<SessionChip />);
        await click(must("collab-chip"));
        expect(useSidebarPopup.getState().open).toBe("session");
        await mounted.unmount();
        mounted = undefined;
        expect(useSidebarPopup.getState().open).toBeNull();
    });
});

describe("InviteChip", () => {
    const invite = (endpointId: string, roundId: string, label = "") => ({ endpointId, roundId, label });

    it("renders nothing without invitations", async () => {
        mounted = await mount(<InviteChip />);
        expect($("collab-invite-chip")).toBeNull();
    });

    it("counts invitations and lists them with the contact's name", async () => {
        await flush(() => state().setContacts({ [A]: { name: "Sam" } }));
        await flush(() => {
            useCollabStore.getState().pushInvite(invite(A, "r1", "Finals"));
        });
        mounted = await mount(<InviteChip />);
        expect(must("collab-invite-chip").textContent).toContain("1 invite");
        await flush(() => useCollabStore.getState().pushInvite(invite(B, "r2")));
        expect(must("collab-invite-chip").textContent).toContain("2 invites");
        await click(must("collab-invite-chip"));
        expect(all("collab-invite-row")).toHaveLength(2);
        expect(all("collab-invite-join")[0].getAttribute("aria-label")).toBe("Join the round Sam shared");
    });

    it("joins or dismisses an invitation, collapsing when the last one goes", async () => {
        await flush(() => {
            useCollabStore.getState().pushInvite(invite(A, "r1"));
            useCollabStore.getState().pushInvite(invite(B, "r2"));
        });
        mounted = await mount(<InviteChip />);
        await click(must("collab-invite-chip"));
        await click(all("collab-invite-join")[0]);
        expect(inbox.acceptInvite).toHaveBeenCalledWith(invite(A, "r1"));
        await click(all("collab-invite-dismiss")[0]);
        expect(useCollabStore.getState().invites).toEqual([invite(B, "r2")]);
        await click(all("collab-invite-dismiss")[0]);
        expect($("collab-invite-chip")).toBeNull();
        expect(useSidebarPopup.getState().open).toBeNull();
    });

    it("shares one popup slot with the session chip", async () => {
        await flush(() => {
            useCollabStore.getState().setStatus("connected");
            useCollabStore.getState().pushInvite(invite(A, "r1"));
        });
        mounted = await mount(
            <>
                <InviteChip />
                <SessionChip />
            </>,
        );
        await click(must("collab-invite-chip"));
        expect($("collab-invite-list")).not.toBeNull();
        await click(must("collab-chip"));
        expect($("collab-invite-list")).toBeNull();
        expect($("collab-chip-peers")).not.toBeNull();
    });
});

describe("ShareButton", () => {
    it("is absent off the desktop", async () => {
        desk.on = false;
        mounted = await mount(<ShareButton />);
        expect($("share-controls")).toBeNull();
    });

    it("offers only Join without a round, and runs the join command", async () => {
        mounted = await mount(<ShareButton />);
        expect($("sidebar-share")).toBeNull();
        await click(must("sidebar-join"));
        expect(cmd.executeCommand).toHaveBeenCalledWith("collab.join");
    });

    it("runs the matching command for each invite and code entry", async () => {
        await flush(() => {
            state().loadRound(makeFlowRound({}), { docPath: "/f/r.ebb" });
            state().setContacts({ [A]: { name: "Sam" } });
        });
        mounted = await mount(<ShareButton />);
        const entries: [string, string][] = [
            ["sidebar-invite-editor", "collab.invite"],
            ["sidebar-invite-viewer", "collab.inviteView"],
            ["sidebar-code-editor", "collab.share"],
            ["sidebar-code-viewer", "collab.shareView"],
        ];
        for (const [id, command] of entries) {
            await flush(() => useSidebarPopup.getState().show("share"));
            await click(must(id));
            expect(cmd.executeCommand).toHaveBeenLastCalledWith(command);
        }
    });

    it("disables saved-partner invites when there are no contacts", async () => {
        await flush(() => state().loadRound(makeFlowRound({}), { docPath: "/f/r.ebb" }));
        mounted = await mount(<ShareButton />);
        await flush(() => useSidebarPopup.getState().show("share"));
        expect(must("sidebar-invite-editor").getAttribute("aria-disabled")).toBe("true");
        expect(must("sidebar-code-editor").getAttribute("aria-disabled")).not.toBe("true");
    });
});

describe("ShareSheet", () => {
    it("walks ready, code, joined and failed screens", async () => {
        mounted = await mount(<ShareSheet />);
        expect($("share-sheet")).toBeNull();
        await flush(() => openShareSheet("editor", "Uses the relay."));
        expect(must("share-status").textContent).toBe("Getting ready...");
        expect(must("share-sheet").textContent).toContain("Invite partner");
        expect(must("share-warning").textContent).toBe("Uses the relay.");

        await flush(() => showShareCode("k7qm3xpv", async () => {}));
        expect(must("share-code").textContent).toBe("K7QM-3XPV");
        expect(must("share-status").textContent).toContain("Waiting for your partner");

        await flush(() => showShareGuest("Sam"));
        expect(must("share-status").textContent).toBe("Sam joined");

        await flush(() => showShareFailure("Could not bind"));
        expect(must("share-status").textContent).toBe("Could not bind");
        expect($("share-warning")).toBeNull();
        expect($("share-code")).toBeNull();
    });

    it("titles a view-only share and describes who can watch", async () => {
        mounted = await mount(<ShareSheet />);
        await flush(() => openShareSheet("viewer", ""));
        await flush(() => showShareCode("k7qm3xpv", async () => {}));
        expect(must("share-sheet").textContent).toContain("Share view only");
        expect(must("share-status").textContent).toContain("watch this round");
        expect($("share-warning")).toBeNull();
    });

    it("takes the code off the air when closed, and when unmounted", async () => {
        const stop = vi.fn(async () => {});
        mounted = await mount(<ShareSheet />);
        await flush(() => openShareSheet("editor", ""));
        await flush(() => showShareCode("k7qm3xpv", stop));
        await key(must("share-sheet"), { key: "Escape" });
        await flush();
        expect(stop).toHaveBeenCalledTimes(1);
        expect($("share-sheet")).toBeNull();

        const stop2 = vi.fn(async () => {});
        await flush(() => openShareSheet("editor", ""));
        await flush(() => showShareCode("abcdefgh", stop2));
        await mounted.unmount();
        mounted = undefined;
        expect(stop2).toHaveBeenCalledTimes(1);
    });
});
