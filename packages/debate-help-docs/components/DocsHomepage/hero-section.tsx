/**
 * @file hero-section.tsx
 * @description Hero section component for the documentation landing page.
 */
"use client"

import { Button } from "../ui/button"
import { Badge } from "../ui/badge"
import { BookOpen, Code2, Compass, FileText } from "lucide-react"
import { Github } from "./github-icon"
import { withBasePath, withDevBasePath } from "../../lib/fumadocs/base-path"

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <div className="absolute inset-0 animated-grid-bg" />
      <div className="absolute inset-0 grid-glow" />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/50 to-background" />

      <div className="container mx-auto px-4  relative">
        <div className="flex flex-col items-center text-center max-w-4xl mx-auto">
          <Badge variant="outline" className="mb-6 px-4 py-1.5 border-primary/30 text-primary">
            Documentation
          </Badge>

          <h1 className="text-4xl md:text-6xl lg:text-7xl font-bold tracking-tight text-balance mb-4">
            <span className="shimmer-text">Debate AI</span> Docs
          </h1>

          <p className="text-base md:text-lg text-muted-foreground max-w-2xl mb-6 text-pretty">
            Guides to the training, practice, and research collaboration tools, plus feature specs, package
            references, and developer docs for debate-ai.com — CARDS, FIAT, LEARN, STREAM, and REASON.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-4 mb-12">
            <Button onClick={() => window.location.href = withBasePath("/features")} size="lg" className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90">
              <Compass className="h-4 w-4" />
              Guides
            </Button>

            <Button onClick={() => window.location.href = withBasePath("/blog")} size="lg" className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90">
              <FileText className="h-4 w-4" />
              Blog
            </Button>

            <Button onClick={() => window.location.href = withBasePath("/")} variant="outline" size="lg" className="gap-2 bg-transparent">
              <BookOpen className="h-4 w-4" />
              Documentation
            </Button>

            <Button onClick={() => window.location.href = withDevBasePath("/")} variant="outline" size="lg" className="gap-2 bg-transparent">
              <Code2 className="h-4 w-4" />
              Dev docs
            </Button>

            <Button onClick={() => window.location.href = "https://github.com/debate/debate-ai.com"} variant="outline" size="lg" className="gap-2 bg-transparent">
              <Github className="h-4 w-4" />
              GitHub
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
