import assert from "node:assert/strict"
import test from "node:test"
import { getProjectedParks } from "../../src/lib/parks.ts"
import {
  buildPassportBook,
  computeStackEdges,
  computeStampPlacement,
  parseVisitDateMs,
  sortParksChronologically,
} from "../../src/lib/passport.ts"
import type { ParkCode, ProjectedPark } from "../../src/types/parks.ts"

test("parseVisitDateMs parses valid date formats to UTC timestamps and rejects invalid inputs", () => {
  assert.equal(parseVisitDateMs("Oct 2024"), Date.UTC(2024, 9, 1))
  assert.equal(parseVisitDateMs("2024-10-14"), Date.UTC(2024, 9, 14))
  assert.equal(parseVisitDateMs("Jun 15, 2023"), Date.UTC(2023, 5, 15))
  assert.equal(parseVisitDateMs("15 Jun 2023"), Date.UTC(2023, 5, 15))
  assert.equal(parseVisitDateMs("2023"), Date.UTC(2023, 0, 1))
  assert.equal(parseVisitDateMs("  September 2022  "), Date.UTC(2022, 8, 1))

  assert.equal(parseVisitDateMs(undefined), null)
  assert.equal(parseVisitDateMs(""), null)
  assert.equal(parseVisitDateMs("   "), null)
  assert.equal(parseVisitDateMs("Spring"), null)
  assert.equal(parseVisitDateMs("2024-13-01"), null)
  assert.equal(parseVisitDateMs("2024-02-30"), null)
})

test("sortParksChronologically orders dated visited parks oldest-to-newest, then undated visited, then unvisited", () => {
  const baseParks = getProjectedParks()
  const yose = baseParks.find((p) => p.code === "YOSE")
  const acad = baseParks.find((p) => p.code === "ACAD")
  const zion = baseParks.find((p) => p.code === "ZION")
  const crla = baseParks.find((p) => p.code === "CRLA")
  const chis = baseParks.find((p) => p.code === "CHIS")
  const dena = baseParks.find((p) => p.code === "DENA")

  assert.ok(yose && acad && zion && crla && chis && dena)

  const sample: readonly ProjectedPark[] = [
    { ...dena, visited: false },
    { ...zion, visited: true, journal: undefined },
    { ...yose, visited: true, journal: { visitedDate: "Oct 2024" } },
    { ...chis, visited: false },
    { ...crla, visited: true, journal: { visitedDate: "2023" } },
    { ...acad, visited: true, journal: { visitedDate: "2023" } },
  ]

  const sorted = sortParksChronologically(sample)
  assert.deepEqual(
    sorted.map((p) => p.code),
    ["ACAD", "CRLA", "YOSE", "ZION", "CHIS", "DENA"],
  )
})

test("buildPassportBook covers all 64 parks with inside-cover-first spread and 4 stamps per page", () => {
  const parks = getProjectedParks()
  const book = buildPassportBook(parks, "all")

  assert.equal(book.filter, "all")
  assert.equal(book.totalParksInBook, 64)
  assert.equal(book.visitedParksInBook, 50)
  assert.equal(book.orderedParks.length, 64)

  assert.equal(book.spreads[0]?.kind, "cover")
  assert.equal(book.spreads[1]?.kind, "inside-cover-first")
  if (book.spreads[1]?.kind === "inside-cover-first") {
    assert.equal(book.spreads[1].pageRight, 1)
    assert.equal(book.spreads[1].rightParks.length, 4)
  }

  const seenCodes = new Set<ParkCode>()
  if (book.spreads[1]?.kind === "inside-cover-first") {
    for (const p of book.spreads[1].rightParks) {
      seenCodes.add(p.code)
    }
  }

  let expectedPage = 2
  for (let i = 2; i < book.spreads.length; i++) {
    const spread = book.spreads[i]
    assert.equal(spread.spreadIndex, i)
    assert.equal(spread.kind, "stamps")
    if (spread.kind === "stamps") {
      assert.equal(spread.pageLeft, expectedPage)
      assert.equal(spread.pageRight, expectedPage + 1)
      assert.ok(spread.leftParks.length >= 1 && spread.leftParks.length <= 4)
      assert.ok(spread.rightParks.length <= 4)
      for (const p of [...spread.leftParks, ...spread.rightParks]) {
        assert.ok(!seenCodes.has(p.code), `Duplicate park ${p.code} in stamps book`)
        seenCodes.add(p.code)
      }
    }
    expectedPage += 2
  }

  assert.equal(seenCodes.size, 64, "Stamps book must include all 64 parks")
  assert.ok(
    !book.spreads.some((sp) => (sp.kind as string) === "bio"),
    "Passport book must not include a bio spread",
  )
})

test("buildPassportBook in 'visited' filter includes only 50 visited parks at 4 per page", () => {
  const parks = getProjectedParks()
  const book = buildPassportBook(parks, "visited")

  assert.equal(book.totalParksInBook, 50)
  assert.equal(book.visitedParksInBook, 50)

  const seenCodes = new Set<ParkCode>()
  for (const spread of book.spreads) {
    if (spread.kind === "inside-cover-first") {
      assert.ok(spread.rightParks.length <= 4)
      for (const p of spread.rightParks) {
        assert.equal(p.visited, true)
        seenCodes.add(p.code)
      }
    } else if (spread.kind === "stamps") {
      assert.ok(spread.leftParks.length <= 4)
      assert.ok(spread.rightParks.length <= 4)
      for (const p of [...spread.leftParks, ...spread.rightParks]) {
        assert.equal(p.visited, true)
        seenCodes.add(p.code)
      }
    }
  }

  assert.equal(seenCodes.size, 50)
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
