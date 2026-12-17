/**
 * @fileoverview Maps philosophical categories, critique sections and public-
 * policy areas onto the research-domain taxonomy used on `/topics`. Overlaps
 * land on an existing domain; Animal, Religion and Culture promote (or add)
 * research-domain-style entries so every resolution still has a home.
 *
 * Source labels in the JSON / docs stay as written — this module is the
 * product taxonomy. The explorer filters and groups only by research domain.
 *
 * @module lib/topic-areas/research-domain-map
 */

import { TOPIC_AREAS, TOPIC_RESOLUTIONS, type TopicArea } from "./topic-areas"
import { VALUE_CATEGORIES, VALUE_RESOLUTIONS, type ValueResolution } from "../value-resolutions/value-resolutions"
import {
  CRITIQUE_SECTIONS,
  CRITIQUE_RESOLUTIONS,
  type CritiqueResolution,
} from "../critique-resolutions/critique-resolutions"
import {
  POLICY_AREAS,
  POLICY_RESOLUTIONS,
  type PolicyResolution,
} from "../policy-resolutions/policy-resolutions"

/**
 * Philosophical category → research domain. Short id prefixes (Nuke, Edu, …)
 * are expanded into the same emoji + title style as historical topic areas.
 */
export const VALUE_CATEGORY_TO_DOMAIN: Readonly<Record<string, string>> = {
  "Nuclear Ethics, Energy, and Security": "Nuclear Policy",
  "Bodily Autonomy, Consent, and Medical Ethics": "Bioethics, Public Health & Drugs",
  "Historical Injustice, Repair, and Collective Memory": "Equality, Identity & Inclusion",
  "Migration, Borders, and Political Membership": "Immigration & Borders",
  "War, Security, and the Ethics of Force": "Military Posture & Intervention",
  "Animal Ethics and the Moral Community": "Animal Rights & Moral Status",
  "Religion, Reason, and Secular Authority": "Religion, Faith & Secular Society",
  "Artificial Intelligence, Expertise, and Human Judgment": "Science, Space & Technology",
  "Privacy, Identity, and Informational Freedom": "Privacy, Surveillance & Data",
  "Punishment, Responsibility, and Human Dignity": "Sentencing, Rehabilitation & Corrections",
  "Policing, Surveillance, and Public Safety": "Policing & Public Safety",
  "Justice, Due Process, and the Rule of Law": "Courts, Rights & Constitutional Law",
  "Housing, Land, and the Right to a Home": "Poverty, Welfare & Housing",
  "Climate Justice and Duties to Future Generations": "Environment & Climate",
  "Public Integrity, Transparency, and Institutional Trust": "Democratic Institutions & Participation",
  "Democracy, Representation, and Political Equality": "Democratic Institutions & Participation",
  "The State, Sovereignty, and Political Authority": "Political & Civic Philosophy",
  "Childhood, Paternalism, and Developing Agency": "Higher Education & Youth",
  "Speech, Media, and the Public Sphere": "Free Speech & Expression",
  "Technology, Ownership, and the Digital Commons": "Science, Space & Technology",
  "Nature, Stewardship, and the Ecological Commons": "Environment & Climate",
  "Science, Innovation, and the Ethics of Risk": "Science, Space & Technology",
  "Health, Care, and Collective Responsibility": "Health Care & Insurance",
  "Work, Exploitation, and Economic Freedom": "Labor, Wages & Unions",
  "Property, Wealth, and Distributive Justice": "Taxation & Fiscal Policy",
  "Markets, Corporations, and Global Economic Justice": "Business, Markets & Regulation",
  "Culture, Sport, and Shared Goods": "Culture, Sport & Shared Goods",
  "Knowledge, Truth, and the Purposes of Education": "Testing, Curriculum & Academic Freedom",
}

/** Critique section headings → research domain. */
export const CRITIQUE_SECTION_TO_DOMAIN: Readonly<Record<string, string>> = {
  "Power, Freedom, and Emancipation": "Civil Liberties & Human Rights",
  "The State, Sovereignty, and Political Authority": "Political & Civic Philosophy",
  "Capitalism, Ideology, and Transformation": "Business, Markets & Regulation",
  "Security, Desecuritization, and Survival": "Military Posture & Intervention",
  "Knowledge, Identity, and the Obligations of Critique": "Equality, Identity & Inclusion",
}

/** Public-policy area headings → research domain. */
export const POLICY_AREA_TO_DOMAIN: Readonly<Record<string, string>> = {
  "Nuclear Policy": "Nuclear Policy",
  "Energy and Renewables": "Energy & Resources",
  "Climate and Environment": "Environment & Climate",
  Healthcare: "Health Care & Insurance",
  "Foreign Policy and Alliances": "Security Alliances & Deterrence",
  "Military Power and War": "Military Posture & Intervention",
  Education: "School Funding & Education Policy",
  Immigration: "Immigration & Borders",
  "Criminal Justice and Civil Liberties": "Civil Liberties & Human Rights",
  "Economy, Labor, and Technology": "Labor, Wages & Unions",
  "Artificial Intelligence": "Science, Space & Technology",
}

export function researchDomainForValue(resolution: Pick<ValueResolution, "category">): string {
  const domain = VALUE_CATEGORY_TO_DOMAIN[resolution.category]
  if (!domain) throw new Error(`No research domain for value category: ${resolution.category}`)
  return domain
}

export function researchDomainForCritique(resolution: Pick<CritiqueResolution, "section">): string {
  const domain = CRITIQUE_SECTION_TO_DOMAIN[resolution.section]
  if (!domain) throw new Error(`No research domain for critique section: ${resolution.section}`)
  return domain
}

export function researchDomainForPolicy(resolution: Pick<PolicyResolution, "area">): string {
  const domain = POLICY_AREA_TO_DOMAIN[resolution.area]
  if (!domain) throw new Error(`No research domain for policy area: ${resolution.area}`)
  return domain
}

/** Combined resolution count per research domain across every resolution set. */
export function countResolutionsByResearchDomain(): Record<string, number> {
  const counts: Record<string, number> = {}
  const bump = (name: string, n = 1) => {
    counts[name] = (counts[name] ?? 0) + n
  }
  for (const r of VALUE_RESOLUTIONS) bump(researchDomainForValue(r))
  for (const r of CRITIQUE_RESOLUTIONS) bump(researchDomainForCritique(r))
  for (const r of POLICY_RESOLUTIONS) bump(researchDomainForPolicy(r))
  for (const r of TOPIC_RESOLUTIONS) bump(r.area)
  return counts
}

/**
 * Research domains that have at least one resolution of any kind, in
 * `areas.json` order (so chips stay stable).
 */
export function researchDomainsWithResolutions(): TopicArea[] {
  const counts = countResolutionsByResearchDomain()
  return TOPIC_AREAS.filter((a) => (counts[a.name] ?? 0) > 0)
}

/** Assert every source taxonomy label maps to a known research domain. */
export function assertResearchDomainCoverage(areas: readonly TopicArea[] = TOPIC_AREAS): void {
  const names = new Set(areas.map((a) => a.name))
  for (const category of VALUE_CATEGORIES) {
    const domain = VALUE_CATEGORY_TO_DOMAIN[category]
    if (!domain || !names.has(domain)) {
      throw new Error(`Value category "${category}" maps to unknown domain "${domain}"`)
    }
  }
  for (const section of CRITIQUE_SECTIONS) {
    const domain = CRITIQUE_SECTION_TO_DOMAIN[section]
    if (!domain || !names.has(domain)) {
      throw new Error(`Critique section "${section}" maps to unknown domain "${domain}"`)
    }
  }
  for (const area of POLICY_AREAS) {
    const domain = POLICY_AREA_TO_DOMAIN[area]
    if (!domain || !names.has(domain)) {
      throw new Error(`Policy area "${area}" maps to unknown domain "${domain}"`)
    }
  }
}
