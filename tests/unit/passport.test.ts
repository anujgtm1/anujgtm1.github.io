import assert from "node:assert/strict"
import test from "node:test"
import { getProjectedParks } from "../../src/lib/parks.ts"
import {
  buildPassportBook,
  computeStackEdges,
  computeStampPlacement,
  getPassportChapterId,
} from "../../src/lib/passport.ts"
import type { ParkCode } from "../../src/types/parks.ts"

test("buildPassportBook covers all 64 parks in 'all' filter with sequential pages", () => {
  const parks = getProjectedParks()
  const book = buildPassportBook(parks, "all")

  assert.equal(book.filter, "all")
  assert.equal(book.totalParksInBook, 64)
  assert.equal(book.visitedParksInBook, 50)

  assert.equal(book.spreads[0]?.kind, "cover")
  assert.equal(book.spreads[1]?.kind, "bio")
  if (book.spreads[1]?.kind === "bio") {
    assert.equal(book.spreads[1].pageLeft, 1)
    assert.equal(book.spreads[1].pageRight, 2)
  }

  const seenCodes = new Set<ParkCode>()
  let expectedPage = 3

  for (let i = 2; i < book.spreads.length; i++) {
    const spread = book.spreads[i]
    assert.equal(spread.spreadIndex, i)
    assert.equal(spread.kind, "stamps")
    if (spread.kind === "stamps") {
      assert.equal(spread.pageLeft, expectedPage)
      assert.equal(spread.pageRight, expectedPage + 1)
      assert.ok(spread.leftParks.length <= 4)
      assert.ok(spread.rightParks.length <= 4)
      assert.ok(spread.leftParks.length > 0)
      for (const p of [...spread.leftParks, ...spread.rightParks]) {
        assert.ok(!seenCodes.has(p.code), `Duplicate park ${p.code} in stamps book`)
        seenCodes.add(p.code)
      }
    }
    expectedPage += 2
  }

  assert.equal(seenCodes.size, 64, "Stamps book must include all 64 parks")
  assert.deepEqual(
    book.chapters.map((c) => c.id),
    ["cover", "bio", "west", "southwest", "mountain-west", "midwest", "east", "alaska-islands"],
  )
  const chapterParkSum = book.chapters.reduce((acc, c) => acc + c.parkCount, 0)
  const chapterVisitedSum = book.chapters.reduce((acc, c) => acc + c.visitedCount, 0)
  assert.equal(chapterParkSum, 64)
  assert.equal(chapterVisitedSum, 50)
})

test("buildPassportBook in 'visited' filter includes 50 visited parks and omits empty Alaska & Islands chapter", () => {
  const parks = getProjectedParks()
  const book = buildPassportBook(parks, "visited")

  assert.equal(book.totalParksInBook, 50)
  assert.equal(book.visitedParksInBook, 50)

  const seenCodes = new Set<ParkCode>()
  for (const spread of book.spreads) {
    if (spread.kind === "stamps") {
      for (const p of [...spread.leftParks, ...spread.rightParks]) {
        assert.equal(p.visited, true)
        seenCodes.add(p.code)
      }
    }
  }

  assert.equal(seenCodes.size, 50)
  assert.ok(
    !book.chapters.some((c) => c.id === "alaska-islands"),
    "Empty Alaska & Islands chapter should be omitted in visited-only mode",
  )

  for (const jump of book.chapters) {
    const targetSpread = book.spreads[jump.spreadIndex]
    assert.ok(targetSpread, `Missing spread at index ${jump.spreadIndex} for ${jump.id}`)
    if (jump.id !== "cover" && jump.id !== "bio") {
      assert.equal(targetSpread.kind, "stamps")
      if (targetSpread.kind === "stamps") {
        assert.equal(targetSpread.chapterId, jump.id)
      }
    }
  }
})

test("buildPassportBook sorts parks alphabetically within each geographic chapter", () => {
  const parks = getProjectedParks()
  const book = buildPassportBook(parks, "all")

  const parksByChapter = new Map<string, string[]>()
  for (const spread of book.spreads) {
    if (spread.kind !== "stamps") continue
    const list = parksByChapter.get(spread.chapterId) ?? []
    for (const p of [...spread.leftParks, ...spread.rightParks]) {
      list.push(p.name)
    }
    parksByChapter.set(spread.chapterId, list)
  }

  for (const [chapterId, names] of parksByChapter.entries()) {
    const sorted = [...names].sort((a, b) => a.localeCompare(b))
    assert.deepEqual(names, sorted, `Parks in chapter ${chapterId} must be alphabetical`)
  }
})

test("computeStampPlacement is deterministic and stays within archival bounds", () => {
  const parks = getProjectedParks()
  for (const park of parks) {
    const s1 = computeStampPlacement(park.code)
    const s2 = computeStampPlacement(park.code)
    assert.deepEqual(s1, s2)
    assert.ok(s1.tiltDeg >= -2.2 && s1.tiltDeg <= 2.2)
    assert.ok(s1.offsetXPercent >= -2.5 && s1.offsetXPercent <= 2.5)
    assert.ok(s1.offsetYPercent >= -2.5 && s1.offsetYPercent <= 2.5)
    assert.ok(s1.cancelTiltDeg >= -20 && s1.cancelTiltDeg <= 18)
    assert.ok(s1.inkOpacity >= 0.55 && s1.inkOpacity <= 0.78)
  }
})

test("computeStackEdges stays bounded 0..8 across cover, middle, and final spreads", () => {
  assert.deepEqual(computeStackEdges(0, 1), { leftLayers: 0, rightLayers: 0 })
  assert.deepEqual(computeStackEdges(0, 10), { leftLayers: 0, rightLayers: 8 })
  assert.deepEqual(computeStackEdges(9, 10), { leftLayers: 8, rightLayers: 0 })

  for (let total = 2; total <= 36; total += 5) {
    for (let idx = 0; idx < total; idx++) {
      const edges = computeStackEdges(idx, total)
      assert.ok(edges.leftLayers >= 0 && edges.leftLayers <= 8)
      assert.ok(edges.rightLayers >= 0 && edges.rightLayers <= 8)
    }
  }
})

test("getPassportChapterId maps every park region to its expected geographic chapter", () => {
  assert.equal(getPassportChapterId("West"), "west")
  assert.equal(getPassportChapterId("Southwest"), "southwest")
  assert.equal(getPassportChapterId("Mountain West"), "mountain-west")
  assert.equal(getPassportChapterId("Midwest"), "midwest")
  assert.equal(getPassportChapterId("East"), "east")
  assert.equal(getPassportChapterId("Alaska"), "alaska-islands")
  assert.equal(getPassportChapterId("Pacific Islands"), "alaska-islands")
  assert.equal(getPassportChapterId("Caribbean"), "alaska-islands")
})
