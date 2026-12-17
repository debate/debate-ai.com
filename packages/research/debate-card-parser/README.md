<p align="center">
    <img src="https://i.imgur.com/J0XD0IN.png" width="200px" />
</p>

<!-- template-git-repo:badges:start -->
<p align="center">
    <a href="https://debate-ai.com/docs"><img src="https://img.shields.io/badge/Docs-blue?logo=ReadTheDocs&logoColor=white" alt="Documentation" /></a>
    <br />
    <a href="https://github.com/debate/debate-ai.com/stargazers"><img src="https://img.shields.io/github/stars/debate/debate-ai.com" alt="GitHub Stars" /></a>
    <br />
    <a href="https://github.com/debate/debate-ai.com/issues"><img src="https://img.shields.io/github/issues/debate/debate-ai.com?logo=github" alt="GitHub Issues" /></a>
    <a href="https://github.com/debate/debate-ai.com/pulls"><img src="https://img.shields.io/github/issues-pr/debate/debate-ai.com?logo=github&label=PRs" alt="Open Pull Requests" /></a>
    <a href="https://github.com/debate/debate-ai.com/pulls?q=is%3Apr+is%3Aclosed"><img src="https://img.shields.io/github/issues-pr-closed/debate/debate-ai.com?logo=github&label=PRs%20merged&color=8957e5" alt="Merged Pull Requests" /></a>
    <a href="https://github.com/debate/debate-ai.com/discussions"><img src="https://img.shields.io/github/discussions/debate/debate-ai.com" alt="GitHub Discussions" /></a>
    <a href="https://github.com/debate/debate-ai.com/commits/master/"><img src="https://img.shields.io/github/last-commit/debate/debate-ai.com.svg" alt="GitHub last commit" /></a>
    <br />
    <a href="https://stackblitz.com/github/debate/debate-ai.com/tree/master/packages/research/debate-card-parser"><img height="20px" src="https://developer.stackblitz.com/img/open_in_stackblitz.svg" alt="Open in StackBlitz" /></a>
    <img src="https://img.shields.io/badge/Bun-14151A?logo=bun&logoColor=white" alt="Bun" /> <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript" /> <img src="https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white" alt="Vitest" />
</p>
<!-- template-git-repo:badges:end -->

# Debate Card Parser: DOCX/HTML to Structured Cards

Comprehensive toolkit for converting debate research documents (DOCX/HTML) into structured debate cards with rich metadata extraction and analysis. 
It transforms debate research documents (DOCX) into structured JSON, capturing citations, highlights, word counts, and error tracking, while preserving the hierarchical structure of debate briefs. Key metadata is extracted for LLM analysis, enabling LLMs to review the full text, identify logic flaws or unsupported claims, and flag overstatements. LLMs also extend warrants, summarize support, and suggest where each card fits within the Topic Research Unified Tree Hierarchy (TRUTH). The system is built for intersubjective, consensus-driven research claim to find ground truth on issues and evaluate any claim's proximity to accepted truths and human values. This can reduce LLM hallucination and steer alignment with common social values as AI gains capacity to replace human  leaders of organizations. Annotated Research Graph Summaries on the overall TRUTH can build GOD: Governance via Online Debate.

## Algorithm: Step-by-Step Conversion Process

### Phase 1: DOCX to Structured Cards
1. **Document Parsing**
   - Preserves original formatting, styles, and structure
   - Maintains bold text, underlines, highlights, and paragraph breaks

2. **HTML Structure Preservation**
   - Converts Word styles to HTML tags (`<b>`, `<u>`, `<mark>`, `<p>`, `<h1-h4>`)
   - Preserves nested formatting and complex styling
   - Maintains document hierarchy through heading tags

3. **HTML Parsing with htmlparser2**
   - Uses streaming HTML parser to process large documents efficiently
   - Tracks element stack and current context (section, subsection, block, card)
   - Maintains state for heading types, paragraphs, and bold text

4. **Hierarchical Structure Detection**
   - **H1 tags**: Section headings (e.g., "5G Innovation")
   - **H2 tags**: Subsection headings (e.g., "1NC---5G Plank") 
   - **H3 tags**: Block headings (e.g., "Counterplan Details")
   - **H4 tags**: Card summaries (e.g., "The CP solves 5G innovation")

5. **Card Content Extraction**
   - **Citation Detection**: Identifies paragraphs with bold text as citations
   - **Author Extraction**: Advanced author name processing with human names recognition:
     - **Standard Format**: "Smith '23" → author: "Smith", author_type: 1, year: 2023
     - **Multiple Authors**: "Wallace & Gromit" → author: "Wallace & Gromit", author_type: 2
     - **Organizational Authors**: "IPCC" → author: "IPCC", author_type: 4
     - **Quote-only**: "'23" → searches full citation for name before quote
     - **Professional Qualifications**: "Breines & Norwegian Political Scientist" → author: "Breines", author_type: 2
   - **Author Type Classification**:
     - `0` = Unknown/error case
     - `1` = Single human author
     - `2` = Two authors (e.g., "Smith & Jones")
     - `3` = More than two authors (uses "et al." format)
     - `4` = Organization (e.g., "IPCC", "UN", "Brookings")
   - **Year Processing**: Multiple extraction methods:
     - 4-digit years: 2023, 1999
     - 2-digit years: '23 → 2023, '99 → 1999
     - Fallback: 1-2 digit numbers in first 5 words of citation
   - **URL Extraction**: Finds HTTP/HTTPS links in citations
   - **Content Assembly**: Joins paragraph content into card body

6. **Text Highlighting Extraction**
   - **Marked Text**: Extracts content within `<mark>` tags
   - **Underlined Text**: Extracts content within `<u>` tags (optional)
   - **Joining**: Combines highlights with ellipsis ("…") or spaces

7. **Word Counting**
   - **Total Words**: Strips HTML tags, normalizes whitespace, counts words
   - **Highlighted Words**: Counts words in marked text (replacing ellipsis with spaces)
   - **Clean Text Processing**: Removes HTML entities and collapses whitespace

8. **Error Detection and Validation**
   - **Missing Fields**: Tracks missing summary, citation, author, year, URL
   - **Invalid Data**: Detects invalid years, malformed URLs
   - **Content Issues**: Identifies empty content, missing highlights
   - **Format Problems**: Flags non-breaking spaces, nested HTML tags
   - **Error Array**: Each card gets an `error` field with descriptive codes

### Phase 2: Metadata Assembly

9. **File Information Extraction**
   - **Filename Parsing**: Extracts category, topic, organization, year from filename
   - **Example**: "Aff - Military Capacity - CNDI 2025.html"
     - category: "Aff"
     - topic: "Military Capacity" 
     - organization: "CNDI"
     - year: 2025

10. **Statistics Generation**
    - **Card Count**: Total number of debate cards extracted
    - **Block Count**: Number of H3 block headings
    - **Quote Count**: Number of cards with citations
    - **Metadata Object**: Summary statistics for the document

### Phase 3: Human Names Recognition System (`human-name-recognizer.js`)

11. **Advanced Author Processing**
    - **92K Human Names Database**: Validates author names against comprehensive database of human names
    - **Professional Qualification Filtering**: Removes titles and qualifications from author names:
      - "Dr. Smith" → "Smith"
      - "Professor Johnson" → "Johnson" 
      - "Breines & Norwegian Political Scientist" → "Breines"
    - **Organization Detection**: Identifies organizational authors using multiple strategies:
      - **Acronym Recognition**: IPCC, UN, WHO, NATO, etc.
      - **Government Agencies**: EPA, FDA, CDC, NASA, etc.
      - **Think Tanks**: Brookings, Heritage, Cato, AEI, etc.
      - **International Organizations**: UN, EU, G7, G20, etc.
      - **Pattern Matching**: Detects organizational suffixes (Inc, Ltd, Corp, etc.)

12. **Multiple Author Handling**
    - **Author Splitting**: Intelligently separates multiple authors:
      - "Smith & Jones" → ["Smith", "Jones"]
      - "Smith, Jones, and Brown" → ["Smith", "Jones", "Brown"]
      - "Smith, Jones & Brown" → ["Smith", "Jones", "Brown"]
    - **Citation Formatting**: Formats citations based on author count:
      - Single: "Smith, John"
      - Two: "Smith, John & Jones, Jane"
      - Multiple: "Smith, John et al."

### Phase 4: Output Structure

13. **JSON Structure Creation**
    ```json
    {
      "metadata": {
        "category": "Aff",
        "title": "Military Capacity",
        "organization": "CNDI", 
        "year": 2025,
        "quotes": 147,
        "blocks": 73
      },
      "outline": [
        {
          "type": 1,
          "text": "Section Heading"
        },
        {
          "type": 2, 
          "text": "Subsection Heading"
        },
        {
          "type": 3,
          "text": "Block Heading"
        },
             "summary": "NATO collapse when Canada invokes Article V causes Extinction.",
      "author": "Benson",
      "author_type": 1,
      "cite": "Benson 24, DPhil political science and government, senior policy analyst for National Security and International Policy @ American Progress. (Robert, 3-26-2024, \"In Defense of NATO: Why the Trans-Atlantic Alliance Matters,\" Center for American Progress, https://www.americanprogress.org/article/in-defense-of-nato-why-the-trans-atlantic-alliance-matters/)",
      "year": 2024,
      "url": "https://www.americanprogress.org/article/in-defense-of-nato-why-the-trans-atlantic-alliance-matters/",
      "html": "<p><u>NATO is an <b>engine of</b></u> post-war <u><b>peace</b></u></p>\n<p><mark>NATO</mark> has <mark>helped</mark> to <b><mark>avert</mark></b> the <b>enormous costs</b>—both human and economic—<u>of a <b><mark>large</mark>-scale <mark>war</mark></b> by fostering a <b>climate of security</b> and predictability</u>. Indeed, Europe has enjoyed an era of peace and stability unprecedented in its history in the decades following World War II. Much of this success owes to <u>NATO’s</u> effective <u>strategy of <b><mark>collective defense</mark></b></u>, which <u><b><mark>deters</mark></b>....",
      "words": 566,
      "wordsMarked": 51
    },
      ]
    }
    ```

## Usage

### Command Line Interface
```bash
# Process single file
node src/docx-to-html-cli.js input.docx

# Process directory of files
node src/process-cards-files.js /path/to/html/files
```

### Programmatic Usage

```typescript
import { docxToCards, docxToHtml, htmlToCards } from 'debate-card-parser';

// Method 1: Direct DOCX to Cards (recommended)
const result = await docxToCards(docxFile, 'filename.docx');
console.log(`Extracted ${result.metadata.quotes} cards`);

// Method 2: DOCX to HTML only
const html = await docxToHtml(docxFile);

// Method 3: Two-step process
const html = await docxToHtml(docxBuffer);
const result = htmlToCards(html, 'filename.docx');
```

#### Input Types Supported

```typescript
// From File upload (browser)
const file = event.target.files[0];
const result = await docxToCards(file, file.name);

// From URL
const result = await docxToCards('https://example.com/cards.docx');

// From ArrayBuffer
const buffer = await fetch(url).then(r => r.arrayBuffer());
const result = await docxToCards(buffer, 'cards.docx');

// From Node.js Buffer
import { readFileSync } from 'fs';
const buffer = readFileSync('./cards.docx');
const result = await docxToCards(buffer, 'cards.docx');
```

#### Parser Options

```typescript
// Customize parsing behavior
const result = await docxToCards(file, 'debate.docx', {
  profile: 'verbatim', // or 'standard' (default)
  minBlankLinesForBoundary: 2, // Card boundary detection
  headingTags: ['h1', 'h2', 'h3', 'h4'],
  summaryPatterns: [/^[A-Z]/],
});
```

## Key Features

- **Hierarchical Preservation**: Maintains debate brief structure (sections → subsections → blocks → cards)
- **Smart Citation Parsing**: Handles various citation formats and edge cases
- **Advanced Author Recognition**: 
  - 92K human names database for validation
  - Multiple author detection (Wallace & Gromit)
  - Organizational author identification (IPCC, UN, Brookings)
  - Professional qualification filtering
- **Author Type Classification**: Distinguishes between individual, multiple, and organizational authors
- **Highlight Extraction**: Preserves marked/underlined text for key evidence
- **Comprehensive Validation**: Tracks data quality issues and missing fields
- **Flexible Year Detection**: Multiple strategies for extracting publication years
- **Author Name Cleaning**: Extracts last names and handles various formats
- **Error Tracking**: Detailed error reporting for data quality assessment

## Human Names Recognition System

### 92K Human Names Database
The system includes a comprehensive database of 92,000+ human names for validation and organization detection. This database helps distinguish between:
- **Human Authors**: Validated against the names database
- **Organizational Authors**: Detected through pattern matching and acronym recognition

### Author Type Classification
Each extracted author is classified with an `author_type` field:

| Type | Description | Example | Citation Format |
|------|-------------|---------|-----------------|
| `0` | Unknown/error | Invalid or unrecognized | Original text |
| `1` | Single human author | "Smith" | "Smith, John" |
| `2` | Two authors | "Wallace & Gromit" | "Wallace, Nick & Gromit, Peter" |
| `3` | Multiple authors (3+) | "Smith, Jones, Brown" | "Smith, John et al." |
| `4` | Single organization | "IPCC", "UN", "Brookings" | "IPCC" |

### Professional Qualification Filtering
The system automatically removes professional titles and qualifications:
- **Titles**: Dr., Professor, PhD, etc.
- **Qualifications**: "Norwegian Political Scientist", "Senior Analyst", etc.
- **Institutional Affiliations**: "at Harvard", "from Brookings", etc.

### Organization Detection
Comprehensive detection of organizational authors including:
- **Government Agencies**: EPA, FDA, CDC, NASA, etc.
- **International Organizations**: UN, NATO, EU, WHO, etc.
- **Think Tanks**: Brookings, Heritage, Cato, AEI, etc.
- **Scientific Organizations**: IPCC, NAS, AAAS, etc.
- **Acronyms**: Any 2-6 character all-caps string

## Error Codes

- `missing_summary`, `missing_citation`, `missing_author`, `missing_year`, `missing_url`
- `invalid_year`, `invalid_url_format`
- `empty_content`, `no_highlighted_text`

## Caselist cites and recut

`parseCaselistCites(markdown)` (`src/extractors/caselist-cites.ts`) reads an openCaselist "cited argument" blob — heading, tag, numbered points and `Farquhar 17 [Sebastian Farquhar, …, 2017, Source, https://… //Lunde …quote…` cites — into structured cites: authors, short and full year, qualifications, source, de-escaped URL, cutter and the quote as ordered text segments with its `AND` / `...` elisions. It never throws.

`recutQuote(sourceText, cite.quote.parts)` (`src/extractors/quote-recut.ts`) locates those segments in the original article text (exact, then fuzzy) and fills the elisions between them from the source; nothing outside the source's own words is ever added. Use `htmlToPlainText` to turn extracted article HTML into that source text. Import these by path (`@debate-ai/card-parser/src/extractors/caselist-cites`) in browser code to keep the docx pipeline out of the bundle.

## Package layout

Logic lives under `src/`, grouped by role; tests live under `test/`.

```
debate-card-parser/
├── src/
│   ├── extractors/   # citation, text and file-name extraction
│   ├── human-name/   # 92k-name database, organization + author heuristics
│   ├── parsers/      # docx → html → cards pipelines
│   ├── types/        # Card, FormatProfile and related types
│   ├── utils/        # card finalization, repair and format profiles
│   └── index.ts      # public entry point
└── test/             # Vitest suites for the pure parsing helpers
```

## Tests

```bash
bun run test        # or: npx vitest run
bun run coverage    # writes ./coverage for this package alone
```

Suites live in `test/` and mirror the `src/` layout. Coverage for every package is
merged at the repo root by `bun run coverage` and uploaded to
[Codecov](https://app.codecov.io/gh/debate/debate-ai.com) by CI.

Current Codecov package coverage on `master` at commit `50322f5` is **14.01%** (tracked under
the `debate-card-parser` flag).
