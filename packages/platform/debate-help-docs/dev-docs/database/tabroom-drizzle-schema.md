---
title: Tabroom Drizzle schema
description: Drizzle SQLite tables converted from the Tabroom kysely-codegen types, beside the app schema
---

# Tabroom Drizzle schema

Typed Drizzle tables for the Tabroom kysely-codegen schema, documented next to
[the app tables](./app-schema.md). Source of truth for names and nullability:
`packages/tournaments/debate-tabroom/src/indexcards/api/data/schema.ts`. Converted catalog:
`apps/debate-web/lib/database/tabroom-schema.ts`.

This page is the Drizzle view of those types. The D1 migration view (indexes,
CHECKs, skipped tables) stays on [Tabroom tables](./tabroom-schema.md).

- **Dialect:** SQLite, same as `schema.ts`. `number` is `integer`;
  `string`, `Date`, `Decimal`, and string unions are `text`.
- **`Decimal`:** kysely `ColumnType<string, number | string>` — stored and
  read as text.
- **`Generated`:** the column has a database default and is optional on
  insert. `id` is an autoincrement primary key. `person.password` is
  Generated and nullable; conversion leaves it without a default and without
  a sample value.
- **String unions:** `event.code_style`, `event.level`, `event.type`,
  `nsda_category.type`, `rating.type`, `rating_tier.type`,
  `result_set.entity`, `result_set.tag`, `server.status`,
  `setting.value_type`, `shift.type`, `student_vote.tag`,
  `sweep_award.period`, `sweep_award.target`, `sweep_event.event_level`,
  `sweep_event.event_type`, `tiebreak.chair`, `tiebreak.result`.
- **No live connection.** This catalog does not add a Tabroom database client,
  DSN, or credentials. `drizzle.config.ts` still points only at `schema.ts`.
- **Name clash:** Tabroom `session` is exported as `tabroomSession`. The
  app's better-auth table remains `session` in `schema.ts`. The D1
  migration still skips Tabroom `session`, `server`, and `campus_log`;
  this conversion keeps them because they are in the kysely `DB` map.
- **Accounts:** `person` is a Tabroom person, not `user`.

## Tables

[`ad`](#ad), [`autoqueue`](#autoqueue), [`ballot`](#ballot), [`campus_log`](#campus_log), [`caselist`](#caselist), [`category`](#category), [`category_setting`](#category_setting), [`change_log`](#change_log), [`chapter`](#chapter), [`chapter_circuit`](#chapter_circuit), [`chapter_judge`](#chapter_judge), [`chapter_setting`](#chapter_setting), [`circuit`](#circuit), [`circuit_membership`](#circuit_membership), [`circuit_setting`](#circuit_setting), [`coach`](#coach), [`concession`](#concession), [`concession_option`](#concession_option), [`concession_purchase`](#concession_purchase), [`concession_purchase_option`](#concession_purchase_option), [`concession_type`](#concession_type), [`conflict`](#conflict), [`contact`](#contact), [`diocese`](#diocese), [`district`](#district), [`email`](#email), [`entry`](#entry), [`entry_setting`](#entry_setting), [`entry_student`](#entry_student), [`event`](#event), [`event_setting`](#event_setting), [`file`](#file), [`fine`](#fine), [`follower`](#follower), [`hotel`](#hotel), [`housing`](#housing), [`housing_slots`](#housing_slots), [`invoice`](#invoice), [`jpool`](#jpool), [`jpool_judge`](#jpool_judge), [`jpool_round`](#jpool_round), [`jpool_setting`](#jpool_setting), [`judge`](#judge), [`judge_hire`](#judge_hire), [`judge_setting`](#judge_setting), [`message`](#message), [`nsda_category`](#nsda_category), [`panel`](#panel), [`panel_setting`](#panel_setting), [`pattern`](#pattern), [`permission`](#permission), [`person`](#person), [`person_quiz`](#person_quiz), [`person_setting`](#person_setting), [`practice`](#practice), [`practice_student`](#practice_student), [`protocol`](#protocol), [`protocol_setting`](#protocol_setting), [`qualifier`](#qualifier), [`quiz`](#quiz), [`rating`](#rating), [`rating_subset`](#rating_subset), [`rating_tier`](#rating_tier), [`region`](#region), [`region_fine`](#region_fine), [`region_setting`](#region_setting), [`result`](#result), [`result_key`](#result_key), [`result_set`](#result_set), [`result_value`](#result_value), [`room`](#room), [`room_strike`](#room_strike), [`round`](#round), [`round_setting`](#round_setting), [`rpool`](#rpool), [`rpool_room`](#rpool_room), [`rpool_round`](#rpool_round), [`rpool_setting`](#rpool_setting), [`school`](#school), [`school_setting`](#school_setting), [`score`](#score), [`server`](#server), [`session`](#session), [`setting`](#setting), [`setting_label`](#setting_label), [`shift`](#shift), [`site`](#site), [`stats`](#stats), [`strike`](#strike), [`student`](#student), [`student_ballot`](#student_ballot), [`student_setting`](#student_setting), [`student_vote`](#student_vote), [`sweep_award`](#sweep_award), [`sweep_award_event`](#sweep_award_event), [`sweep_event`](#sweep_event), [`sweep_include`](#sweep_include), [`sweep_rule`](#sweep_rule), [`sweep_set`](#sweep_set), [`tabroom_setting`](#tabroom_setting), [`tiebreak`](#tiebreak), [`timeslot`](#timeslot), [`topic`](#topic), [`tourn`](#tourn), [`tourn_circuit`](#tourn_circuit), [`tourn_fee`](#tourn_fee), [`tourn_ignore`](#tourn_ignore), [`tourn_setting`](#tourn_setting), [`tourn_site`](#tourn_site), [`webpage`](#webpage), [`weekend`](#weekend)

### ad

Sponsor/banner ads shown on Tabroom pages, with an approval workflow.

_Drizzle export `ad`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `approved` | integer | no | `0` | Approved by an admin. |
| `approved_by` | integer | no |  | Approver (`person.id`). |
| `background` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `end` | text (Date) | yes | Generated |  |
| `filename` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `person` | integer | no |  | References `person.id`. |
| `sort_order` | integer | yes | Generated |  |
| `start` | text (Date) | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `url` | text | yes | Generated |  |

### autoqueue

Queued automatic actions (e.g. auto-blast or auto-publish) for a round or event, run at `active_at`.

_Drizzle export `autoqueue`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `active_at` | text (Date) | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `created_by` | integer | no | `0` | Person who created it (`person.id`). |
| `event` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `message` | text | yes | Generated |  |
| `round` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### ballot

One judge's ballot for one entry in one panel (section): side, speaker order, and audit/confirmation state.

_Drizzle export `ballot`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `approved` | integer | yes | Generated |  |
| `audit` | integer | no | `0` |  |
| `audited_by` | integer | yes | Generated |  |
| `bye` | integer | no | `0` | Marks a bye. |
| `chair` | integer | no | `0` | Panel chair. |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `entered_by` | integer | yes | Generated |  |
| `entry` | integer | yes | Generated |  |
| `forfeit` | integer | no | `0` |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `judge_started` | text (Date) | yes | Generated |  |
| `panel` | integer | no | `0` | References `panel.id`. |
| `seat` | text | yes | Generated |  |
| `side` | integer | no | `0` | Side (1 = Aff/Pro, 2 = Neg/Con). |
| `speakerorder` | integer | no | `0` |  |
| `started_by` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tv` | integer | no | `0` |  |

### campus_log

Log of online-campus (virtual room) events for a panel.

_Drizzle export `campusLog`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `description` | text | no | `""` | Description. |
| `entry` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `marker` | integer | yes | Generated |  |
| `panel` | integer | yes | Generated |  |
| `person` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `student` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | no | `0` | References `tourn.id`. |
| `uuid` | text | yes | Generated |  |

### caselist

Links a person (and partner) to an openCaselist page for an event.

_Drizzle export `caselist`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `eventcode` | integer | no | `0` |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `partner` | integer | yes | Generated |  |
| `person` | integer | no |  | References `person.id`. |
| `slug` | text | no |  | URL slug. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### category

Judge category within a tournament (a pool of judges shared by events).

_Drizzle export `category`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `abbr` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `pattern` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### category_setting

Key/value settings for a judge category.

_Drizzle export `categorySetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `category` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | no | `""` | Setting value (short). |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### change_log

Audit log of tab and registration changes (moves, drops, fines).

_Drizzle export `changeLog`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `category` | integer | yes | Generated |  |
| `chapter` | integer | yes | Generated |  |
| `circuit` | integer | yes | Generated |  |
| `count` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `deleted` | integer | yes | Generated |  |
| `description` | text | yes | Generated |  |
| `entry` | integer | yes | Generated |  |
| `event` | integer | yes | Generated |  |
| `fine` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `new_panel` | integer | yes | Generated |  |
| `old_panel` | integer | yes | Generated |  |
| `panel` | integer | yes | Generated |  |
| `person` | integer | yes | Generated |  |
| `round` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### chapter

A school/club as a permanent organization, independent of any one tournament.

_Drizzle export `chapter`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `ceeb` | text | yes | Generated |  |
| `city` | text | yes | Generated |  |
| `coaches` | text | yes | Generated |  |
| `country` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `district` | integer | yes | Generated |  |
| `formal` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `ipeds` | text | yes | Generated |  |
| `level` | text | yes | Generated |  |
| `name` | text | no | `""` | Display name. |
| `naudl` | integer | no | `0` |  |
| `nces` | text | yes | Generated |  |
| `nsda` | integer | yes | Generated |  |
| `postal` | text | yes | Generated |  |
| `self_prefs` | integer | no | `0` |  |
| `state` | text | yes | Generated |  |
| `street` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `zip` | integer | yes | Generated |  |

### chapter_circuit

A chapter's membership in a circuit.

_Drizzle export `chapterCircuit`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `chapter` | integer | no | `0` | References `chapter.id`. |
| `circuit` | integer | yes | Generated |  |
| `circuit_membership` | integer | yes | Generated |  |
| `code` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `full_member` | integer | no | `0` |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `region` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### chapter_judge

A judge on a chapter's permanent roster.

_Drizzle export `chapterJudge`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `ada` | integer | no | `0` | Needs accessible (ADA) rooms. |
| `chapter` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `diet` | text | yes | Generated |  |
| `email` | text | yes | Generated |  |
| `first` | text | yes | Generated |  |
| `gender` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `last` | text | yes | Generated |  |
| `middle` | text | yes | Generated |  |
| `notes` | text | yes | Generated |  |
| `notes_timestamp` | text (Date) | yes | Generated |  |
| `nsda` | integer | yes | Generated |  |
| `person` | integer | yes | Generated |  |
| `person_request` | integer | yes | Generated |  |
| `phone` | text | yes | Generated |  |
| `retired` | integer | no | `0` | No longer active on the roster. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### chapter_setting

Key/value settings for a chapter.

_Drizzle export `chapterSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `chapter` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `setting` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### circuit

A league or circuit tournaments belong to (e.g. a state association).

_Drizzle export `circuit`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `abbr` | text | yes | Generated |  |
| `active` | integer | yes | Generated |  |
| `country` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `state` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tz` | text | yes | Generated |  |
| `webname` | text | yes | Generated |  |

### circuit_membership

Membership types a circuit offers.

_Drizzle export `circuitMembership`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `approval` | integer | yes | Generated |  |
| `circuit` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `description` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### circuit_setting

Key/value settings for a circuit.

_Drizzle export `circuitSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `circuit` | integer | no | `0` | References `circuit.id`. |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | no | `""` | Setting value (short). |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### coach

A coach credited on an entry or student.

_Drizzle export `coach`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated |  |
| `created_by` | integer | no | `0` | Person who created it (`person.id`). |
| `entry` | integer | no | `0` | References `entry.id`. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `nsda` | integer | no | `0` | NSDA membership id. |
| `person` | integer | no |  | References `person.id`. |
| `student` | integer | no | `0` | References `student.id`. |
| `timestamp` | text (Date) | yes | Generated |  |

### concession

Items a tournament sells (shirts, meals), with price, deadline and caps.

_Drizzle export `concession`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `billing_code` | text | yes | Generated |  |
| `cap` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `deadline` | text (Date) | yes | Generated |  |
| `description` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `price` | text (Decimal) | yes | Generated |  |
| `school_cap` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### concession_option

Options of a concession type (e.g. a shirt size).

_Drizzle export `concessionOption`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `concession_type` | integer | no |  | References `concession_type.id`. |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `description` | text | no |  | Description. |
| `disabled` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | no |  | Display name. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### concession_purchase

A school's order of a concession.

_Drizzle export `concessionPurchase`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `concession` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `fulfilled` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `invoice` | integer | yes | Generated |  |
| `placed` | text (Date) | yes | Generated |  |
| `quantity` | integer | no |  |  |
| `school` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### concession_purchase_option

Options chosen on a concession purchase.

_Drizzle export `concessionPurchaseOption`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `concession_option` | integer | no |  | References `concession_option.id`. |
| `concession_purchase` | integer | no |  | References `concession_purchase.id`. |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### concession_type

Option groups for a concession (e.g. size).

_Drizzle export `concessionType`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `concession` | integer | no |  | References `concession.id`. |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `description` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | no |  | Display name. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### conflict

A standing conflict between a person and another person or chapter (judging constraints).

_Drizzle export `conflict`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `added_by` | integer | yes | Generated |  |
| `chapter` | integer | yes | Generated |  |
| `conflicted` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `person` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `type` | text | yes | Generated |  |

### contact

A school's contacts for a tournament (official, on-site).

_Drizzle export `contact`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `book` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `created_by` | integer | yes | Generated |  |
| `email` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `nsda` | integer | yes | Generated |  |
| `official` | integer | yes | Generated |  |
| `onsite` | integer | yes | Generated |  |
| `person` | integer | no |  | References `person.id`. |
| `school` | integer | no |  | References `school.id`. |
| `timestamp` | text (Date) | yes | Generated |  |

### diocese

Catholic Forensic League diocese.

_Drizzle export `diocese`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `active` | integer | no | `0` | Whether active. |
| `archdiocese` | integer | no | `0` |  |
| `code` | text | yes | Generated |  |
| `cooke_award_points` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `quota` | integer | yes | Generated |  |
| `state` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### district

NSDA district.

_Drizzle export `district`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `chair` | integer | yes | Generated |  |
| `code` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `financials` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `level` | integer | yes | Generated |  |
| `location` | text | yes | Generated |  |
| `name` | text | yes | Generated |  |
| `realm` | text | yes | Generated |  |
| `region` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### email

Emails sent through Tabroom to a tournament or circuit.

_Drizzle export `email`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `circuit` | integer | yes | Generated |  |
| `content` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `hidden` | integer | no | `0` | Hidden from public lists. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `metadata` | text | yes | Generated |  |
| `person` | integer | yes | Generated |  |
| `sender` | integer | yes | Generated |  |
| `sender_raw` | text | yes | Generated |  |
| `sent_at` | text (Date) | yes | Generated |  |
| `sent_to` | text | yes | Generated |  |
| `subject` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### entry

A competitor entry (an individual or team) in one event at one tournament.

_Drizzle export `entry`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `active` | integer | no | `0` | Whether active. |
| `ada` | integer | yes | Generated |  |
| `code` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `dropped` | integer | no | `0` |  |
| `event` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `registered_by` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `unconfirmed` | integer | no | `0` |  |
| `waitlist` | integer | no | `0` | On the waitlist. |

### entry_setting

Key/value settings for an entry.

_Drizzle export `entrySetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `entry` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no |  | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### entry_student

Students on an entry.

_Drizzle export `entryStudent`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated |  |
| `entry` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `student` | integer | no | `0` | References `student.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### event

An event (division) at a tournament, e.g. Varsity LD.

_Drizzle export `event`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `abbr` | text | yes | Generated |  |
| `category` | integer | yes | Generated |  |
| `code_style` | text (`code_name`, `full_initials`, `initials`, `last_names`, `names`, `names_lastfirst`, `numbers`, `prepend_school`, `register`, `school_first_names`, `school_last_names`, `school_name_only`, `school_names`, `school_number`, `schoolname_code`) | no | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `fee` | text (Decimal) | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `level` | text (`champ`, `es-novice`, `es-open`, `jv`, `middle`, `novice`, `open`) | no | Generated | Competition level. |
| `name` | text | yes | Generated |  |
| `nsda_category` | integer | yes | Generated |  |
| `pattern` | integer | yes | Generated |  |
| `rating_subset` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `type` | text (`academic`, `attendee`, `congress`, `debate`, `mock_trial`, `speech`, `wsdc`, `wudc`) | no | Generated | Kind of row; values defined upstream. |

### event_setting

Key/value settings for an event.

_Drizzle export `eventSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `event` | integer | no |  | References `event.id`. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | no | `""` | Setting value (short). |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### file

Uploaded files (postings, invoices, documents) attached to a tournament, school, entry or webpage.

_Drizzle export `file`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `bill_category` | text | yes | Generated |  |
| `circuit` | integer | yes | Generated |  |
| `coach` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `district` | integer | yes | Generated |  |
| `entry` | integer | yes | Generated |  |
| `event` | integer | yes | Generated |  |
| `filename` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `label` | text | yes | Generated |  |
| `page_order` | integer | yes | Generated |  |
| `parent` | integer | yes | Generated |  |
| `person` | integer | yes | Generated |  |
| `published` | integer | no | `0` | Publicly visible. |
| `school` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `type` | text | yes | Generated |  |
| `uploaded` | text (Date) | yes | Generated |  |
| `webpage` | integer | yes | Generated |  |

### fine

Fines and payments levied on a school or judge.

_Drizzle export `fine`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `amount` | text (Decimal) | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `deleted` | integer | no | `0` | Soft-delete flag. |
| `deleted_at` | text (Date) | yes | Generated |  |
| `deleted_by` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `invoice` | integer | yes | Generated |  |
| `judge` | integer | yes | Generated |  |
| `levied_at` | text (Date) | yes | Generated |  |
| `levied_by` | integer | yes | Generated |  |
| `parent` | integer | yes | Generated |  |
| `payment` | integer | no | `0` |  |
| `person` | integer | yes | Generated |  |
| `reason` | text | yes | Generated |  |
| `region` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### follower

People following an entry, judge, school or tournament for notifications.

_Drizzle export `follower`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `entry` | integer | yes | Generated |  |
| `follower` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `person` | integer | no | `0` | References `person.id`. |
| `school` | integer | yes | Generated |  |
| `student` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `type` | text | yes | Generated |  |

### hotel

Hotels offered by a tournament.

_Drizzle export `hotel`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `multiple` | integer | yes | Generated |  |
| `name` | text | yes | Generated |  |
| `no_confirm` | integer | yes | Generated |  |
| `surcharge` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `tourn_default` | integer | yes | Generated |  |

### housing

Housing requests for students and judges per night.

_Drizzle export `housing`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `night` | text (Date) | yes | Generated |  |
| `requested` | text (Date) | yes | Generated |  |
| `requestor` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `student` | integer | yes | Generated |  |
| `tba` | integer | no | `0` |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `type` | text | yes | Generated |  |
| `waitlist` | integer | no | `0` | On the waitlist. |

### housing_slots

Housing capacity per night.

_Drizzle export `housingSlots`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `night` | text (Date) | yes | Generated |  |
| `slots` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### invoice

Invoices to a school.

_Drizzle export `invoice`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `blu_number` | text | yes | Generated |  |
| `blusynergy` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `details` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `paid` | integer | yes | Generated |  |
| `school` | integer | no |  | References `school.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `total` | text (Decimal) | no | `"0"` |  |

### jpool

A judge pool (a subset of a category's judges used for particular rounds).

_Drizzle export `jpool`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `category` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `parent` | integer | yes | Generated |  |
| `site` | integer | no | `0` | References `site.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### jpool_judge

Judges in a judge pool.

_Drizzle export `jpoolJudge`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `jpool` | integer | yes | Generated |  |
| `judge` | integer | no | `0` | References `judge.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### jpool_round

Rounds a judge pool serves.

_Drizzle export `jpoolRound`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `jpool` | integer | yes | Generated |  |
| `round` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### jpool_setting

Key/value settings for a judge pool.

_Drizzle export `jpoolSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `jpool` | integer | yes | Generated |  |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no |  | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### judge

A judge registered at a tournament.

_Drizzle export `judge`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `active` | integer | no | `0` | Whether active. |
| `ada` | integer | no | `0` | Needs accessible (ADA) rooms. |
| `alt_category` | integer | yes | Generated |  |
| `category` | integer | yes | Generated |  |
| `chapter_judge` | integer | yes | Generated |  |
| `code` | text | yes | Generated |  |
| `covers` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `first` | text | yes | Generated |  |
| `hired` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `last` | text | yes | Generated |  |
| `middle` | text | yes | Generated |  |
| `obligation` | integer | yes | Generated |  |
| `person` | integer | yes | Generated |  |
| `person_request` | integer | yes | Generated |  |
| `registered_by` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `score` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tmp` | text | yes | Generated |  |

### judge_hire

Hired-judge requests and acceptances.

_Drizzle export `judgeHire`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `category` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `entries_accepted` | integer | yes | Generated |  |
| `entries_requested` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `region` | integer | yes | Generated |  |
| `requested_at` | text (Date) | yes | Generated |  |
| `requestor` | integer | yes | Generated |  |
| `rounds_accepted` | integer | yes | Generated |  |
| `rounds_requested` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### judge_setting

Key/value settings for a judge (paradigm flags, availability).

_Drizzle export `judgeSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `conditional` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | no | `""` | Setting value (short). |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### message

In-app messages to a person.

_Drizzle export `message`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `body` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `deleted_at` | text (Date) | yes | Generated |  |
| `email` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `person` | integer | yes | Generated |  |
| `read_at` | text (Date) | yes | Generated |  |
| `sender` | integer | yes | Generated |  |
| `sender_string` | text | yes | Generated |  |
| `subject` | text | yes | Generated |  |
| `timestamp` | text (Date) | yes | Generated |  |
| `tourn` | integer | yes | Generated |  |
| `url` | text | yes | Generated |  |
| `visible_at` | text (Date) | yes | Generated |  |

### nsda_category

NSDA event categories.

_Drizzle export `nsdaCategory`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `code` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `national` | integer | no | `0` |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `type` | text (`c`, `d`, `s`) | yes | Generated |  |

### panel

A section: one room in one round, holding its entries' ballots.

_Drizzle export `panel`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `bracket` | integer | yes | Generated |  |
| `bye` | integer | no | `0` | Marks a bye. |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `flight` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `letter` | text | yes | Generated |  |
| `publish` | integer | yes | Generated |  |
| `room` | integer | yes | Generated |  |
| `round` | integer | yes | Generated |  |
| `started` | text (Date) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### panel_setting

Key/value settings for a panel.

_Drizzle export `panelSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `panel` | integer | no | `0` | References `panel.id`. |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | no | `""` | Setting value (short). |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### pattern

Event double-entry patterns.

_Drizzle export `pattern`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `exclude` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `max` | integer | yes | Generated |  |
| `name` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `type` | integer | yes | Generated |  |

### permission

What a person may administer (tournament, circuit, chapter, event…).

_Drizzle export `permission`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `category` | integer | yes | Generated |  |
| `chapter` | integer | yes | Generated |  |
| `circuit` | integer | yes | Generated |  |
| `created_by` | integer | yes | Generated |  |
| `details` | text | yes | Generated |  |
| `district` | integer | yes | Generated |  |
| `event` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `person` | integer | yes | Generated |  |
| `region` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### person

A Tabroom account. Separate from this app's `user` table. `password` is a sensitive credential column: never log it or invent a value.

_Drizzle export `person`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `accesses` | integer | yes | Generated |  |
| `city` | text | yes | Generated |  |
| `country` | text | yes | Generated |  |
| `created_at` | text (Date) | no | `CURRENT_TIMESTAMP` | When the row was created. |
| `email` | text | no | `""` | References `email.id`. |
| `first` | text | yes | Generated |  |
| `gender` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `last` | text | yes | Generated |  |
| `last_access` | text (Date) | yes | Generated |  |
| `middle` | text | yes | Generated |  |
| `no_email` | integer | no | `0` |  |
| `nsda` | integer | yes | Generated |  |
| `pass_timestamp` | text (Date) | yes | Generated |  |
| `password` | text | yes |  | Sensitive: Tabroom password hash. Never log, invent, or copy into fixtures. |
| `phone` | integer | yes | Generated |  |
| `postal` | text | yes | Generated |  |
| `pronoun` | text | yes | Generated |  |
| `provider` | text | yes | Generated |  |
| `site_admin` | integer | yes | Generated |  |
| `state` | text | yes | Generated |  |
| `street` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tz` | text | yes | Generated |  |
| `zip` | text | yes | Generated |  |

### person_quiz

A person's answers to a quiz (e.g. judge training).

_Drizzle export `personQuiz`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `answers` | text | yes | Generated |  |
| `approved_by` | integer | yes | Generated |  |
| `completed` | integer | no | `0` |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `hidden` | integer | no | `0` | Hidden from public lists. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `pending` | integer | no | `0` |  |
| `person` | integer | no |  | References `person.id`. |
| `quiz` | integer | no |  | References `quiz.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `updated_at` | text (Date) | yes | Generated |  |

### person_setting

Key/value settings for a person.

_Drizzle export `personSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `person` | integer | yes | Generated |  |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | no | `""` | Setting value (short). |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### practice

Chapter practice sessions.

_Drizzle export `practice`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `chapter` | integer | no |  | References `chapter.id`. |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `created_by` | integer | no | `0` | Person who created it (`person.id`). |
| `end` | text (Date) | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `reported` | integer | no | `0` |  |
| `start` | text (Date) | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### practice_student

Students at a practice session.

_Drizzle export `practiceStudent`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `created_by` | integer | no | `0` | Person who created it (`person.id`). |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `practice` | integer | no |  | References `practice.id`. |
| `student` | integer | no |  | References `student.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### protocol

A tiebreak set used to rank entries.

_Drizzle export `protocol`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### protocol_setting

Key/value settings for a tiebreak set.

_Drizzle export `protocolSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `protocol` | integer | yes | Generated |  |
| `setting` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### qualifier

Qualifications an entry earned at a tournament.

_Drizzle export `qualifier`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `entry` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `qualifier_tourn` | integer | yes | Generated |  |
| `result` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### quiz

Quizzes and certifications (e.g. judge training) with optional badges.

_Drizzle export `quiz`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `admin_only` | integer | no | `0` |  |
| `approval` | integer | no | `0` |  |
| `badge` | text | yes | Generated |  |
| `badge_description` | text | yes | Generated |  |
| `badge_link` | text | yes | Generated |  |
| `circuit` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `description` | text | yes | Generated |  |
| `hidden` | integer | no | `0` | Hidden from public lists. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `label` | text | yes | Generated |  |
| `nsda_course` | integer | yes | Generated |  |
| `person` | integer | no |  | References `person.id`. |
| `questions` | text | yes | Generated |  |
| `show_answers` | integer | no | `0` |  |
| `sitewide` | integer | no | `0` |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### rating

Judge preference ratings or ordinals entered by entries/schools.

_Drizzle export `rating`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `entered` | text (Date) | yes | Generated |  |
| `entry` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `ordinal` | integer | no | `0` |  |
| `percentile` | text (Decimal) | yes | Generated |  |
| `rating_subset` | integer | yes | Generated |  |
| `rating_tier` | integer | no | `0` | References `rating_tier.id`. |
| `side` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `type` | text (`coach`, `entry`, `school`) | yes | Generated |  |

### rating_subset

Subsets of a category with separate ratings.

_Drizzle export `ratingSubset`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `category` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### rating_tier

Rating tiers (e.g. 1-6 pref tiers) and their constraints.

_Drizzle export `ratingTier`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `category` | integer | yes | Generated |  |
| `conflict` | integer | no | `0` | References `conflict.id`. |
| `description` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `max` | text (Decimal) | yes | Generated |  |
| `min` | text (Decimal) | yes | Generated |  |
| `name` | text | yes | Generated |  |
| `rating_subset` | integer | yes | Generated |  |
| `start` | integer | no | `0` | Start time. |
| `strike` | integer | no | `0` | References `strike.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `type` | text (`coach`, `mpj`) | yes | Generated |  |

### region

Regions within a tournament or circuit.

_Drizzle export `region`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `arch` | integer | yes | Generated |  |
| `circuit` | integer | yes | Generated |  |
| `code` | text | yes | Generated |  |
| `cooke_pts` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `quota` | integer | yes | Generated |  |
| `sweeps` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### region_fine

Fines levied on a region.

_Drizzle export `regionFine`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `amount` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `levied_at` | text (Date) | yes | Generated |  |
| `levied_by` | integer | yes | Generated |  |
| `reason` | text | yes | Generated |  |
| `region` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### region_setting

Key/value settings for a region.

_Drizzle export `regionSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `event` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `region` | integer | yes | Generated |  |
| `setting` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### result

One row of a published result set (an entry's rank or place).

_Drizzle export `result`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `cache` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `entry` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `panel` | integer | yes | Generated |  |
| `percentile` | text (Decimal) | yes | Generated |  |
| `place` | text | yes | Generated |  |
| `rank` | integer | yes | Generated |  |
| `result_set` | integer | yes | Generated |  |
| `round` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `student` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### result_key

Column definitions of a result set.

_Drizzle export `resultKey`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `description` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `no_sort` | integer | yes | Generated |  |
| `result_set` | integer | yes | Generated |  |
| `sort_desc` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### result_set

A published results report (final places, speaker awards, sweepstakes).

_Drizzle export `resultSet`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `bracket` | integer | no | `0` |  |
| `cache` | text | yes | Generated |  |
| `circuit` | integer | yes | Generated |  |
| `coach` | integer | yes | Generated |  |
| `code` | text | yes | Generated |  |
| `entity` | text (`entry`, `judge`, `school`, `student`) | yes | Generated |  |
| `event` | integer | yes | Generated |  |
| `generated` | text (Date) | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `label` | text | yes | Generated |  |
| `nsda_category` | integer | yes | Generated |  |
| `published` | integer | no | `0` | Publicly visible. |
| `sweep_award` | integer | yes | Generated |  |
| `sweep_set` | integer | yes | Generated |  |
| `tag` | text (`bracket`, `chamber`, `circuit`, `cume`, `final`, `nsda`, `other`, `qualifier`, `scores`, `seed`, `speaker`, `sweep`, `table`) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### result_value

Cell values of a result row.

_Drizzle export `resultValue`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `priority` | integer | yes | Generated |  |
| `protocol` | integer | yes | Generated |  |
| `result` | integer | yes | Generated |  |
| `result_key` | integer | no | `0` | References `result_key.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |

### room

A room at a site, including online-room URLs.

_Drizzle export `room`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `ada` | integer | no | `0` | Needs accessible (ADA) rooms. |
| `api` | integer | yes | Generated |  |
| `building` | text | yes | Generated |  |
| `capacity` | integer | yes | Generated |  |
| `deleted` | integer | no | `0` | Soft-delete flag. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `inactive` | integer | no | `0` |  |
| `judge_password` | text | yes | Generated |  |
| `judge_url` | text | yes | Generated |  |
| `name` | text | no | `""` | Display name. |
| `notes` | text | yes | Generated |  |
| `password` | text | yes | Generated |  |
| `quality` | integer | yes | Generated |  |
| `rowcount` | integer | yes | Generated |  |
| `seats` | integer | yes | Generated |  |
| `site` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `url` | text | yes | Generated |  |

### room_strike

Constraints keeping an entry, judge or event out of a room.

_Drizzle export `roomStrike`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `end` | text (Date) | yes | Generated |  |
| `entry` | integer | yes | Generated |  |
| `event` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `room` | integer | yes | Generated |  |
| `start` | text (Date) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `type` | text | yes | Generated |  |

### round

A round of an event (prelim or elim), its timeslot and publish flags.

_Drizzle export `round`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `event` | integer | yes | Generated |  |
| `flighted` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `label` | text | yes | Generated |  |
| `name` | integer | yes | Generated |  |
| `paired_at` | text (Date) | yes | Generated |  |
| `post_feedback` | integer | yes | Generated |  |
| `post_primary` | integer | yes | Generated |  |
| `post_secondary` | integer | yes | Generated |  |
| `protocol` | integer | yes | Generated |  |
| `published` | integer | yes | Generated |  |
| `runoff` | integer | yes | Generated |  |
| `site` | integer | yes | Generated |  |
| `start_time` | text (Date) | yes | Generated |  |
| `timeslot` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `type` | text | yes | Generated |  |

### round_setting

Key/value settings for a round.

_Drizzle export `roundSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `round` | integer | yes | Generated |  |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no |  | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### rpool

A room pool.

_Drizzle export `rpool`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | no |  | References `tourn.id`. |

### rpool_room

Rooms in a room pool.

_Drizzle export `rpoolRoom`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `room` | integer | no |  | References `room.id`. |
| `rpool` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### rpool_round

Rounds a room pool serves.

_Drizzle export `rpoolRound`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `round` | integer | no |  | References `round.id`. |
| `rpool` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### rpool_setting

Key/value settings for a room pool.

_Drizzle export `rpoolSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `rpool` | integer | yes | Generated |  |
| `setting` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### school

A school's registration at one tournament (links to its `chapter`).

_Drizzle export `school`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `chapter` | integer | yes | Generated |  |
| `code` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `district` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `onsite` | integer | no | `0` | Checked in on site. |
| `region` | integer | yes | Generated |  |
| `registered_by` | integer | yes | Generated |  |
| `state` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### school_setting

Key/value settings for a school's registration.

_Drizzle export `schoolSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `chapter` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `last_changed` | integer | yes | Generated |  |
| `school` | integer | yes | Generated |  |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no |  | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### score

Scores on a ballot: speaker points, ranks, and comments (`content`).

_Drizzle export `score`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `ballot` | integer | yes | Generated |  |
| `content` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `position` | integer | no | `0` |  |
| `speech` | integer | no | `0` |  |
| `student` | integer | no | `0` | References `student.id`. |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `topic` | text | yes | Generated |  |
| `value` | integer | no | `0` | Setting value (short). |

### server

Upstream server inventory (unused here).

_Drizzle export `server`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `hostname` | text | no |  |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `linode_id` | integer | yes | Generated |  |
| `status` | text (`built`, `deploying`, `installing`, `provisioning`, `running`) | yes | Generated |  |
| `timestamp` | text (Date) | yes | Generated | Last modified. |

### session

Tabroom login sessions. Distinct from better-auth's `session` table.

Drizzle export `tabroomSession`, SQL name `session`. Not the app auth table.


_Drizzle export `tabroomSession`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `agent_data` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated |  |
| `defaults` | text | yes | Generated |  |
| `geoip` | text | yes | Generated |  |
| `id` | integer | no | autoincrement |  |
| `ip` | text | yes | Generated |  |
| `last_access` | text (Date) | yes | Generated |  |
| `person` | integer | no | `0` |  |
| `push_active` | text (Date) | yes | Generated |  |
| `push_notify` | text | yes | Generated |  |
| `su` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` |  |
| `userkey` | text | yes | Generated |  |

### setting

Catalog of setting tags used by every `*_setting` table.

_Drizzle export `setting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `conditions` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `subtype` | text | no |  |  |
| `tag` | text | no |  | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `type` | text | no |  | Kind of row; values defined upstream. |
| `value_type` | text (`bool`, `datetime`, `decimal`, `enum`, `integer`, `string`, `text`) | yes | Generated |  |

### setting_label

Labels and help text for settings.

_Drizzle export `settingLabel`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `guide` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `label` | text | yes | Generated |  |
| `lang` | text | yes | Generated |  |
| `options` | text | yes | Generated |  |
| `setting` | integer | no |  | References `setting.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### shift

Judge shifts/time blocks a judge can be struck from.

_Drizzle export `shift`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `category` | integer | yes | Generated |  |
| `end` | text (Date) | yes | Generated |  |
| `fine` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `no_hires` | integer | no | `0` |  |
| `start` | text (Date) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `type` | text (`both`, `signup`, `strike`) | yes | Generated |  |

### site

A tournament venue.

_Drizzle export `site`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `circuit` | integer | yes | Generated |  |
| `directions` | text | yes | Generated |  |
| `dropoff` | text | yes | Generated |  |
| `host` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | no | `""` | Display name. |
| `online` | integer | no | `0` |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### stats

Aggregate statistics per event.

_Drizzle export `stats`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `event` | integer | no |  | References `event.id`. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `type` | text | yes | Generated |  |
| `value` | text (Decimal) | yes | Generated |  |

### strike

Constraints on when or whom a judge may judge.

_Drizzle export `strike`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `conflict` | integer | no | `0` | References `conflict.id`. |
| `conflictee` | integer | no | `0` |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `dioregion` | integer | yes | Generated |  |
| `district` | integer | yes | Generated |  |
| `end` | text (Date) | yes | Generated |  |
| `entered_by` | integer | yes | Generated |  |
| `entry` | integer | yes | Generated |  |
| `event` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge` | integer | yes | Generated |  |
| `region` | integer | yes | Generated |  |
| `registrant` | integer | no | `0` |  |
| `school` | integer | yes | Generated |  |
| `shift` | integer | yes | Generated |  |
| `start` | text (Date) | yes | Generated |  |
| `timeslot` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
| `type` | text | yes | Generated |  |

### student

A student on a chapter's roster.

_Drizzle export `student`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `chapter` | integer | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `first` | text | no | `""` | First name. |
| `gender` | text | yes | Generated |  |
| `grad_year` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `last` | text | no | `""` | Last name. |
| `middle` | text | yes | Generated |  |
| `novice` | integer | no | `0` |  |
| `nsda` | integer | yes | Generated |  |
| `person` | integer | yes | Generated |  |
| `person_request` | integer | yes | Generated |  |
| `phonetic` | text | yes | Generated |  |
| `retired` | integer | no | `0` | No longer active on the roster. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### student_ballot

Student-congress ballots cast by students.

_Drizzle export `studentBallot`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `entered_by` | integer | yes | Generated |  |
| `entry` | integer | no | `0` | References `entry.id`. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `panel` | integer | no | `0` | References `panel.id`. |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | integer | yes | Generated |  |
| `voter` | integer | no | `0` |  |

### student_setting

Key/value settings for a student.

_Drizzle export `studentSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `setting` | integer | yes | Generated |  |
| `student` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | yes | Generated |  |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### student_vote

Student votes (congress presiding officer, rankings).

_Drizzle export `studentVote`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `entered_at` | text (Date) | yes | Generated |  |
| `entered_by` | integer | yes | Generated |  |
| `entry` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `panel` | integer | yes | Generated |  |
| `tag` | text (`nominee`, `rank`, `winloss`) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | integer | yes | Generated |  |
| `voter` | integer | yes | Generated |  |

### sweep_award

Sweepstakes award definitions.

_Drizzle export `sweepAward`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `circuit` | integer | yes | Generated |  |
| `count` | integer | no | `0` | Count. |
| `description` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `min_entries` | integer | no | `0` |  |
| `min_schools` | integer | no | `0` |  |
| `name` | text | no |  | Display name. |
| `period` | text (`annual`, `cumulative`) | yes | Generated |  |
| `target` | text (`entry`, `individual`, `school`) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### sweep_award_event

Event groupings for a sweepstakes award.

_Drizzle export `sweepAwardEvent`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `abbr` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `level` | text | yes | Generated |  |
| `name` | text | no |  | Display name. |
| `sweep_set` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### sweep_event

Events counted in a sweepstakes set.

_Drizzle export `sweepEvent`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `event` | integer | yes | Generated |  |
| `event_level` | text (`all`, `champ`, `es-novice`, `es-open`, `jv`, `middle`, `novice`, `open`) | yes | Generated |  |
| `event_type` | text (`all`, `congress`, `debate`, `speech`, `wsdc`, `wudc`) | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `nsda_category` | integer | yes | Generated |  |
| `sweep_award_event` | integer | yes | Generated |  |
| `sweep_set` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### sweep_include

Nesting between sweepstakes sets.

_Drizzle export `sweepInclude`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `child` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `parent` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |

### sweep_rule

Point rules of a sweepstakes set.

_Drizzle export `sweepRule`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `count` | text | yes | Generated |  |
| `count_round` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `place` | integer | yes | Generated |  |
| `protocol` | integer | yes | Generated |  |
| `rev_min` | integer | yes | Generated |  |
| `sweep_set` | integer | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `truncate` | integer | yes | Generated |  |
| `value` | text | yes | Generated |  |

### sweep_set

A set of sweepstakes rules for a tournament.

_Drizzle export `sweepSet`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `sweep_award` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### tabroom_setting

Site-wide Tabroom settings.

_Drizzle export `tabroomSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `person` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `value` | text | no | `""` | Setting value (short). |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### tiebreak

One tiebreaker within a protocol (what it counts, drops and how it orders).

_Drizzle export `tiebreak`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `chair` | text (`all`, `chair`, `nonchair`) | no | Generated | Panel chair. |
| `child` | integer | yes | Generated |  |
| `count` | text | no | `""` | Count. |
| `count_round` | integer | yes | Generated |  |
| `highlow` | integer | yes | Generated |  |
| `highlow_count` | integer | yes | Generated |  |
| `highlow_target` | integer | yes | Generated |  |
| `highlow_threshold` | integer | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `multiplier` | integer | yes | Generated |  |
| `name` | text | yes | Generated |  |
| `priority` | integer | yes | Generated |  |
| `protocol` | integer | yes | Generated |  |
| `result` | text (`loss`, `split`, `win`) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `truncate` | integer | yes | Generated |  |
| `truncate_smallest` | integer | no | `0` |  |
| `violation` | integer | yes | Generated |  |

### timeslot

A block of time rounds are scheduled into.

_Drizzle export `timeslot`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `end` | text (Date) | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | yes | Generated |  |
| `start` | text (Date) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### topic

Debate resolutions by event type and school year.

_Drizzle export `topic`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `created_by` | integer | no | `0` | Person who created it (`person.id`). |
| `event_type` | text | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `pattern` | text | yes | Generated |  |
| `school_year` | integer | yes | Generated |  |
| `sort_order` | integer | yes | Generated |  |
| `source` | text | yes | Generated |  |
| `tag` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `topic_text` | text | yes | Generated |  |

### tourn

A tournament: name, location, dates and registration window.

_Drizzle export `tourn`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `city` | text | yes | Generated |  |
| `country` | text | yes | Generated |  |
| `end` | text (Date) | yes | Generated |  |
| `hidden` | integer | no | `0` | Hidden from public lists. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `name` | text | no | `""` | Display name. |
| `reg_end` | text (Date) | yes | Generated |  |
| `reg_start` | text (Date) | yes | Generated |  |
| `start` | text (Date) | yes | Generated |  |
| `state` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tz` | text | yes | Generated |  |
| `webname` | text | yes | Generated |  |

### tourn_circuit

Circuits a tournament belongs to.

_Drizzle export `tournCircuit`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `approved` | integer | no | `0` | Approved by an admin. |
| `circuit` | integer | no | `0` | References `circuit.id`. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | no | `0` | References `tourn.id`. |

### tourn_fee

Tournament fees and late fees.

_Drizzle export `tournFee`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `amount` | text (Decimal) | yes | Generated |  |
| `end` | text (Date) | yes | Generated |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `reason` | text | yes | Generated |  |
| `start` | text (Date) | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### tourn_ignore

People hiding a tournament from their list.

_Drizzle export `tournIgnore`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `person` | integer | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### tourn_setting

Key/value settings for a tournament.

_Drizzle export `tournSetting`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `setting` | integer | yes | Generated |  |
| `tag` | text | no | `""` | Machine name (for `*_setting` tables, the setting key). |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | no | `0` | References `tourn.id`. |
| `value` | text | no | `""` | Setting value (short). |
| `value_date` | text (Date) | yes | Generated |  |
| `value_text` | text | yes | Generated |  |

### tourn_site

Sites a tournament uses.

_Drizzle export `tournSite`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `site` | integer | no | `0` | References `site.id`. |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |

### webpage

Pages of a tournament's website.

_Drizzle export `webpage`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `content` | text | yes | Generated |  |
| `created_at` | text (Date) | yes | Generated | When the row was created. |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `last_editor` | integer | yes | Generated |  |
| `page_order` | integer | yes | Generated |  |
| `parent` | integer | yes | Generated |  |
| `published` | integer | no | `0` | Publicly visible. |
| `sidebar` | text | yes | Generated |  |
| `sitewide` | integer | no | `0` |  |
| `slug` | text | yes | Generated |  |
| `special` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `title` | text | yes | Generated |  |
| `tourn` | integer | yes | Generated |  |

### weekend

A weekend/date block of a multi-weekend tournament (e.g. districts) with its deadlines.

_Drizzle export `weekend`, `tabroom-schema.ts`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
| `city` | text | yes | Generated |  |
| `drop_deadline` | text (Date) | no |  |  |
| `end` | text (Date) | no |  | End time. |
| `fine_deadline` | text (Date) | no |  |  |
| `freeze_deadline` | text (Date) | no |  |  |
| `id` | integer | no | autoincrement | Primary key (autoincrement). |
| `judge_deadline` | text (Date) | no |  |  |
| `name` | text | no |  | Display name. |
| `reg_end` | text (Date) | no |  | Registration closes. |
| `reg_start` | text (Date) | no |  | Registration opens. |
| `site` | integer | yes | Generated |  |
| `start` | text (Date) | no |  | Start time. |
| `state` | text | yes | Generated |  |
| `timestamp` | text (Date) | no | `CURRENT_TIMESTAMP` | Last modified. |
| `tourn` | integer | yes | Generated |  |
