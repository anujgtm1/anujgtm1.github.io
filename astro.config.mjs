import { defineConfig } from "astro/config"
import mdx from "@astrojs/mdx"
import sitemap from "@astrojs/sitemap"
import tailwind from "@astrojs/tailwind"
import solidJs from "@astrojs/solid-js"
import { magazineStudio } from "./src/integrations/magazineStudio.ts"

// https://astro.build/config
export default defineConfig({
  site: "https://www.anujgtm.com",
  integrations: [
    mdx(),
    sitemap(),
    solidJs(),
    tailwind({ applyBaseStyles: false }),
    magazineStudio(),
  ],
})