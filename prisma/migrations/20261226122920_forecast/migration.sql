-- CreateTable
CREATE TABLE "finances"."ForecastAdjustment" (
    "id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "days" DOUBLE PRECISION NOT NULL,
    "dailyRate" INTEGER NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ForecastAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finances"."ForecastScenario" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "daysPerWeek" DOUBLE PRECISION NOT NULL,
    "dailyRate" INTEGER NOT NULL,
    "workingDays" INTEGER NOT NULL DEFAULT 218,
    "leaveDays" INTEGER NOT NULL DEFAULT 25,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ForecastScenario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ForecastAdjustment_month_key" ON "finances"."ForecastAdjustment"("month");

-- CHECK que le schéma Prisma ne sait pas exprimer : jours par demi-journée, montants et bornes.
ALTER TABLE "finances"."ForecastAdjustment" ADD CONSTRAINT "ForecastAdjustment_days_check" CHECK ("days" >= 0 AND "days" * 2 = floor("days" * 2));
ALTER TABLE "finances"."ForecastAdjustment" ADD CONSTRAINT "ForecastAdjustment_dailyRate_check" CHECK ("dailyRate" > 0);
ALTER TABLE "finances"."ForecastScenario" ADD CONSTRAINT "ForecastScenario_daysPerWeek_check" CHECK ("daysPerWeek" BETWEEN 0.5 AND 5 AND "daysPerWeek" * 2 = floor("daysPerWeek" * 2));
ALTER TABLE "finances"."ForecastScenario" ADD CONSTRAINT "ForecastScenario_dailyRate_check" CHECK ("dailyRate" > 0);
ALTER TABLE "finances"."ForecastScenario" ADD CONSTRAINT "ForecastScenario_workingDays_check" CHECK ("workingDays" > 0);
ALTER TABLE "finances"."ForecastScenario" ADD CONSTRAINT "ForecastScenario_leaveDays_check" CHECK ("leaveDays" BETWEEN 0 AND "workingDays");
