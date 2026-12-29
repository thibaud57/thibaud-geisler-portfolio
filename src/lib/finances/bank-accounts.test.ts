import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { TODAY } from "@/testing/finances"

import { statementDay } from "./bank-accounts"

const STORED_ON = isoDayToDate("2027-02-28")
const CHOSEN = isoDayToDate("2027-03-10")

const stored = { balanceCents: 483075, balanceOn: STORED_ON }

describe("statementDay", () => {
  it.each(["4830,75", "4830.75", " 4830,75 "])(
    "keeps the stored date while the balance still reads '%s'",
    (typedBalance) => {
      const day = statementDay({ stored, typedBalance, chosenOn: null, today: TODAY })

      expect(day).toEqual(STORED_ON)
    },
  )

  it("keeps the stored date of an overdraft typed with the sign the app shows", () => {
    const overdrawn = { balanceCents: -25050, balanceOn: STORED_ON }

    const day = statementDay({
      stored: overdrawn,
      typedBalance: "\u2212250,50",
      chosenOn: null,
      today: TODAY,
    })

    expect(day).toEqual(STORED_ON)
  })

  it.each(["4900", "-4830,75", ""])(
    "moves to today once the balance reads '%s'",
    (typedBalance) => {
      const day = statementDay({ stored, typedBalance, chosenOn: null, today: TODAY })

      expect(day).toEqual(TODAY)
    },
  )

  it.each(["4830,75", "4900"])(
    "keeps the day chosen in the form with a balance of '%s'",
    (typedBalance) => {
      const day = statementDay({ stored, typedBalance, chosenOn: CHOSEN, today: TODAY })

      expect(day).toEqual(CHOSEN)
    },
  )

  it("dates a new account today", () => {
    const day = statementDay({ stored: null, typedBalance: "", chosenOn: null, today: TODAY })

    expect(day).toEqual(TODAY)
  })
})
