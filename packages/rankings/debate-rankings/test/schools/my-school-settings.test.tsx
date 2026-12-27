// @vitest-environment jsdom
/**
 * @fileoverview "My school" settings: the signed-out / loading / error states,
 * the user's claims with code entry and withdrawal, and the claim form's
 * validation and submit messages.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { MySchoolClaimsResponse, SchoolClaim } from "../../src/schools/school-claims";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const api = vi.hoisted(() => ({
  fetchMySchoolClaims: vi.fn(),
  fetchSchoolNames: vi.fn(),
  submitSchoolClaim: vi.fn(),
  updateSchoolClaim: vi.fn(),
  withdrawSchoolClaim: vi.fn(),
}));
vi.mock("../../src/schools/school-claims", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/schools/school-claims")>()),
  ...api,
}));

const { MySchoolSettings } = await import("../../src/schools/ui/MySchoolSettings");

const claim = (over: Partial<SchoolClaim> = {}): SchoolClaim => ({
  id: "c1",
  schoolSlug: "lincoln-high-school",
  schoolName: "Lincoln High School",
  isNewSchool: false,
  role: "coach",
  schoolEmail: "pat@lincoln.k12.us",
  emailVerified: false,
  explanation: null,
  status: "pending",
  reviewNote: null,
  createdAt: 1,
  reviewedAt: null,
  ...over,
});

const signedIn = (over: Partial<MySchoolClaimsResponse> = {}): MySchoolClaimsResponse => ({
  signedIn: true,
  claims: [],
  ownedSchools: [],
  ...over,
});

let view: Mounted | null = null;

async function show(data: MySchoolClaimsResponse | Error) {
  if (data instanceof Error) api.fetchMySchoolClaims.mockRejectedValue(data);
  else api.fetchMySchoolClaims.mockResolvedValue(data);
  view = await mount(<MySchoolSettings />);
  await flush();
  return view.container;
}

const button = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
const input = (root: HTMLElement, selector: string) => root.querySelector(selector) as HTMLInputElement;

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.fetchSchoolNames.mockResolvedValue(["Lincoln High School", "Nueva School"]);
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("MySchoolSettings states", () => {
  it("shows a loading note until the claims arrive", async () => {
    let resolve!: (v: MySchoolClaimsResponse) => void;
    api.fetchMySchoolClaims.mockReturnValue(new Promise((r) => (resolve = r)));
    view = await mount(<MySchoolSettings />);
    expect(view.container.textContent).toBe("Loading…");
    await flush(() => resolve(signedIn()));
    expect(view.container.textContent).toContain("Claim a school");
  });

  it("asks signed-out users to sign in", async () => {
    const root = await show({ signedIn: false, claims: [], ownedSchools: [] });
    expect(root.textContent).toContain("Sign in to claim your school's page.");
    expect(root.querySelector("form")).toBeNull();
  });

  it("shows the load error", async () => {
    const root = await show(new Error("Couldn't load your school claims."));
    expect(root.textContent).toContain("Couldn't load your school claims.");
    expect(root.textContent).not.toContain("Sign in");
    expect(root.querySelector("form")).toBeNull();
  });

  it("loads the claims on Try again", async () => {
    const root = await show(new Error("The server is busy."));
    api.fetchMySchoolClaims.mockResolvedValue(signedIn({ claims: [claim()] }));
    await click(button(root, "Try again"));
    expect(root.textContent).toContain("Waiting on a moderator");
    expect(root.textContent).not.toContain("The server is busy.");
  });

  it("keeps the claims and a half-typed form when a refresh fails, until one works", async () => {
    api.withdrawSchoolClaim.mockResolvedValue(undefined);
    const root = await show(signedIn({ claims: [claim()] }));
    await type(input(root, 'input[maxlength="120"]'), "Nueva School");
    api.fetchMySchoolClaims.mockRejectedValue(new Error("The server is busy."));
    await click(button(root, "Withdraw"));
    expect(root.textContent).toContain("Couldn't refresh your claims. The server is busy.");
    expect(root.textContent).toContain("Your claims");
    expect(input(root, 'input[maxlength="120"]').value).toBe("Nueva School");

    api.fetchMySchoolClaims.mockResolvedValue(signedIn());
    await click(button(root, "Try again"));
    expect(root.textContent).not.toContain("Couldn't refresh");
    expect(button(root, "Withdraw")).toBeUndefined();
    expect(input(root, 'input[maxlength="120"]').value).toBe("Nueva School");
  });

  it("links the schools the user already manages", async () => {
    const root = await show(signedIn({ ownedSchools: [{ slug: "nueva", name: "Nueva School" }] }));
    const link = root.querySelector("a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/@nueva");
    expect(link.textContent).toBe("Nueva School");
    expect(root.textContent).toContain("Schools you manage");
  });
});

describe("claim rows", () => {
  it("labels each claim's role, status, verification and moderator note", async () => {
    const root = await show(
      signedIn({
        claims: [
          claim({ id: "a", role: "admin", status: "approved", emailVerified: true }),
          claim({ id: "b", schoolName: "Nueva School", status: "rejected", reviewNote: "Not on the staff page" }),
        ],
      }),
    );
    const text = root.textContent ?? "";
    expect(text).toContain("Administrator");
    expect(text).toContain("Approved");
    expect(text).toContain("Verified pat@lincoln.k12.us");
    expect(text).toContain("Not approved");
    expect(text).toContain("Moderator: Not on the staff page");
    // Approved claims cannot be withdrawn; rejected ones can be dismissed.
    expect(button(root, "Withdraw")).toBeUndefined();
    expect(button(root, "Dismiss")).toBeDefined();
  });

  it("withdraws a claim and reloads the list", async () => {
    api.withdrawSchoolClaim.mockResolvedValue(undefined);
    const root = await show(signedIn({ claims: [claim()] }));
    api.fetchMySchoolClaims.mockClear();
    await click(button(root, "Withdraw"));
    expect(api.withdrawSchoolClaim).toHaveBeenCalledWith("c1");
    expect(api.fetchMySchoolClaims).toHaveBeenCalledTimes(1);
  });

  it("shows the error when withdrawing fails and does not reload", async () => {
    api.withdrawSchoolClaim.mockRejectedValue(new Error("Already reviewed."));
    const root = await show(signedIn({ claims: [claim()] }));
    api.fetchMySchoolClaims.mockClear();
    await click(button(root, "Withdraw"));
    expect(root.textContent).toContain("Already reviewed.");
    expect(api.fetchMySchoolClaims).not.toHaveBeenCalled();
  });

  describe("waiting on a code", () => {
    const awaiting = () => signedIn({ claims: [claim({ status: "awaiting_email" })] });

    it("keeps only six digits and enables Verify once complete", async () => {
      const root = await show(awaiting());
      const code = input(root, 'input[aria-label="Verification code"]');
      expect(button(root, "Verify").disabled).toBe(true);
      await type(code, "12a34-5678");
      expect(code.value).toBe("123456");
      expect(button(root, "Verify").disabled).toBe(false);
    });

    it("submits the code", async () => {
      api.updateSchoolClaim.mockResolvedValue({ claim: claim() });
      const root = await show(awaiting());
      await type(input(root, 'input[aria-label="Verification code"]'), "654321");
      await click(button(root, "Verify"));
      expect(api.updateSchoolClaim).toHaveBeenCalledWith("c1", { action: "verify", code: "654321" });
    });

    it("asks for a new code and says so", async () => {
      api.updateSchoolClaim.mockResolvedValue({ claim: claim() });
      const root = await show(awaiting());
      await click(button(root, "Send a new code"));
      expect(api.updateSchoolClaim).toHaveBeenCalledWith("c1", { action: "resend" });
      expect(root.textContent).toContain("A new code is on its way.");
    });

    it("shows a wrong-code error from the server", async () => {
      api.updateSchoolClaim.mockRejectedValue(new Error("That code is wrong."));
      const root = await show(awaiting());
      await type(input(root, 'input[aria-label="Verification code"]'), "000000");
      await click(button(root, "Verify"));
      expect(root.textContent).toContain("That code is wrong.");
    });
  });
});

describe("claim form", () => {
  const schoolInput = (root: HTMLElement) => input(root, 'input[maxlength="120"]');
  const submitButton = (root: HTMLElement) => button(root, "Submit claim");

  it("lists the school names as suggestions", async () => {
    const root = await show(signedIn());
    const options = [...root.querySelectorAll("#school-claim-options option")].map((o) => o.getAttribute("value"));
    expect(options).toEqual(["Lincoln High School", "Nueva School"]);
  });

  it("falls back to an empty list when school names cannot load", async () => {
    api.fetchSchoolNames.mockRejectedValue(new Error("down"));
    const root = await show(signedIn());
    expect(root.querySelectorAll("#school-claim-options option")).toHaveLength(0);
  });

  it("tells the user to pick a listed school, or create one", async () => {
    const root = await show(signedIn());
    await type(schoolInput(root), "Lincon High");
    expect(root.textContent).toContain("Pick a school from the list, or tick the box to create it.");
    expect(schoolInput(root).getAttribute("aria-invalid")).toBe("true");
    await click(input(root, 'input[type="checkbox"]'));
    expect(root.textContent).not.toContain("Pick a school from the list");
    expect(root.querySelector("#school-claim-options")).toBeNull();
    expect(root.textContent).toContain("New school's name");
  });

  it("rejects personal email addresses", async () => {
    const root = await show(signedIn());
    await type(schoolInput(root), "Lincoln High School");
    await type(input(root, 'input[type="email"]'), "coach@gmail.com");
    expect(root.textContent).toContain("personal addresses like Gmail can't verify a school");
    expect(submitButton(root).disabled).toBe(true);
    await type(input(root, 'input[type="email"]'), "coach@lincoln.k12.us");
    expect(root.textContent).toContain("six-digit code");
    expect(submitButton(root).disabled).toBe(false);
  });

  it("files an email claim and points the user at their inbox", async () => {
    api.submitSchoolClaim.mockResolvedValue({ claim: claim({ status: "awaiting_email" }), delivery: "emailed" });
    const root = await show(signedIn());
    await type(schoolInput(root), "  Lincoln High School ");
    await type(input(root, 'input[type="email"]'), " coach@lincoln.k12.us ");
    api.fetchMySchoolClaims.mockClear();
    await click(submitButton(root));
    expect(api.submitSchoolClaim).toHaveBeenCalledWith({
      schoolName: "Lincoln High School",
      isNewSchool: false,
      role: "coach",
      schoolEmail: "coach@lincoln.k12.us",
    });
    expect(root.textContent).toContain("Check pat@lincoln.k12.us for a six-digit code");
    expect(schoolInput(root).value).toBe("");
    expect(api.fetchMySchoolClaims).toHaveBeenCalledTimes(1);
  });

  it("explains when the code was only logged by the server", async () => {
    api.submitSchoolClaim.mockResolvedValue({ claim: claim({ status: "awaiting_email" }), delivery: "logged" });
    const root = await show(signedIn());
    await type(schoolInput(root), "Nueva School");
    await type(input(root, 'input[type="email"]'), "a@nueva.edu");
    await click(submitButton(root));
    expect(root.textContent).toContain("the code was written to the server log");
  });

  it("requires a long enough explanation and files it for review", async () => {
    api.submitSchoolClaim.mockResolvedValue({ claim: claim(), delivery: "emailed" });
    const root = await show(signedIn());
    await click(input(root, 'input[name="claim-method"]:not(:checked)'));
    await click(input(root, 'input[type="checkbox"]'));
    await type(schoolInput(root), "Brand New Academy");
    const select = root.querySelector("select") as HTMLSelectElement;
    await flush(() => {
      select.value = "admin";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const textarea = root.querySelector("textarea") as HTMLTextAreaElement;
    await type(textarea, "too short");
    expect(submitButton(root).disabled).toBe(true);
    const explanation = "I have coached the Brand New Academy team for six years.";
    await type(textarea, explanation);
    expect(submitButton(root).disabled).toBe(false);
    await click(submitButton(root));
    expect(api.submitSchoolClaim).toHaveBeenCalledWith({
      schoolName: "Brand New Academy",
      isNewSchool: true,
      role: "admin",
      explanation,
    });
    expect(root.textContent).toContain("A moderator will review it");
  });

  it("shows the server's rejection", async () => {
    api.submitSchoolClaim.mockRejectedValue(new Error("You already have a claim for this school."));
    const root = await show(signedIn());
    await type(schoolInput(root), "Lincoln High School");
    await type(input(root, 'input[type="email"]'), "coach@lincoln.k12.us");
    await click(submitButton(root));
    expect(root.textContent).toContain("You already have a claim for this school.");
    expect(schoolInput(root).value).toBe("Lincoln High School");
  });
});
