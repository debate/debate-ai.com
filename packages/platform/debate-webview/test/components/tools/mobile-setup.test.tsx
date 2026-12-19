import { describe, expect, it } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"

import MobileSetupPage from "../../../src/routes/coaching/laptopless/page"

describe("MobileSetupPage", () => {
  it("recommends the Arteck Bluetooth keyboard, not the Bnnwa model", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).toContain("Arteck Universal Backlit Bluetooth Keyboard with Touchpad")
    expect(html).not.toContain("Bnnwa")
  })

  it("links the keyboard to the correct affiliate URL", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).toContain("https://amzn.to/4z1Isay")
  })

  it("does not leak the old affiliate link from the replaced keyboard", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).not.toContain("https://amzn.to/4hgaLLt")
  })

  it("uses the provided image URL for the keyboard", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).toContain("https://i.imgur.com/EKNFuEf.jpeg")
  })

  it("references the Arteck keyboard in the pairing step, not Bnnwa", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).toContain("Arteck")
    expect(html).not.toContain("Bnnwa")
  })

  it("no longer lists the Anker charging station", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).not.toContain("Anker Nano Charging Station")
    expect(html).not.toContain("https://amzn.to/4zeWEgy")
  })

  it("lists the desk clamp power strip with its affiliate link and image", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).toContain("Desk Clamp Power Strip with USB-C")
    expect(html).toContain("https://amzn.to/4zCDu4H")
    expect(html).toContain("https://i.imgur.com/2jnfQjH.jpeg")
  })

  it("lists the spinning pens with their affiliate link and image", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).toContain("Spinning Pens (2-Pack, Black &amp; White)")
    expect(html).toContain("https://amzn.to/4ytQZTP")
    expect(html).toContain("https://i.imgur.com/7Vi3oaR.jpeg")
  })

  it("lists every recommended gear item with its role", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).toContain("Hands-free phone mount")
    expect(html).toContain("Bluetooth keyboard for the phone")
    expect(html).toContain("Fast-charging cables for phone &amp; keyboard")
    expect(html).toContain("Keep the phone alive all day")
    expect(html).toContain("Giant floating screen, no laptop")
    expect(html).toContain("A phone to run it on")
    expect(html).toContain("Phone service &amp; data")
    expect(html).toContain("145W charger for phone &amp; laptop")
  })

  it("lists the Baseus 145W power bank with its affiliate link and image", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)

    expect(html).toContain(
      "Baseus 25000mAh Power Bank, CCC Certified 145W Laptop Portable Charger",
    )
    expect(html).toContain("https://link.amazon/B07Yd2JlS")
    expect(html).toContain("https://i.imgur.com/SdbNFAx.jpeg")
  })

  it("lists the 60W cables last in Recommended gear (after the Baseus power bank)", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)
    const cables = html.indexOf("LISEN 60W USB-C to USB-C Cable (5-Pack)")
    const baseus = html.indexOf(
      "Baseus 25000mAh Power Bank, CCC Certified 145W Laptop Portable Charger",
    )
    const anker = html.indexOf("Anker 20,000mAh Power Bank")

    expect(cables).toBeGreaterThan(-1)
    expect(baseus).toBeGreaterThan(-1)
    expect(anker).toBeGreaterThan(-1)
    expect(cables).toBeGreaterThan(baseus)
    expect(cables).toBeGreaterThan(anker)
  })

  it("keeps the standalone title, description, and Back control when not embedded", () => {
    const html = renderToStaticMarkup(<MobileSetupPage />)
    expect(html).toContain("Mobile Tools Setup")
    expect(html).toContain("Go laptop-less")
    expect(html).toContain("Back")
  })

  it("drops title, description, and Back when embedded in the Team hub", () => {
    const html = renderToStaticMarkup(<MobileSetupPage embedded />)
    expect(html).not.toContain("Mobile Tools Setup")
    expect(html).not.toContain("Go laptop-less")
    expect(html).not.toContain(">Back<")
    expect(html).toContain("Recommended gear")
  })
})
