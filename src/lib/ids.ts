import { z } from "zod"

// Le message ne sert qu'aux champs de formulaire, dont l'erreur s'affiche telle quelle ;
// ailleurs le schéma nu suffit.
const nonEmptyId = (message?: string) => z.string().trim().min(1, message)

export const personIdField = (message?: string) => nonEmptyId(message).brand<"PersonId">()
export const companyIdField = (message?: string) => nonEmptyId(message).brand<"CompanyId">()
export const opportunityIdField = (message?: string) => nonEmptyId(message).brand<"OpportunityId">()
export const personIdSchema = personIdField()
export const companyIdSchema = companyIdField()
export const opportunityIdSchema = opportunityIdField()
export const prospectingActionIdSchema = nonEmptyId().brand<"ProspectingActionId">()
export const interviewIdSchema = nonEmptyId().brand<"InterviewId">()
export const signalIdSchema = nonEmptyId().brand<"SignalId">()
export const sourcingCandidateIdSchema = nonEmptyId().brand<"SourcingCandidateId">()
export const weeklyReviewIdSchema = nonEmptyId().brand<"WeeklyReviewId">()
export const assistantConversationIdSchema = nonEmptyId().brand<"AssistantConversationId">()
export const tagIdSchema = nonEmptyId().brand<"TagId">()
export const projectIdSchema = nonEmptyId().brand<"ProjectId">()
export const devProjectIdField = (message?: string) => nonEmptyId(message).brand<"DevProjectId">()
export const devProjectIdSchema = devProjectIdField()
export const devCardIdSchema = nonEmptyId().brand<"DevCardId">()
export const devAuditIdSchema = nonEmptyId().brand<"DevAuditId">()
export const devSpecSessionIdSchema = nonEmptyId().brand<"DevSpecSessionId">()
export const devFindingIdSchema = nonEmptyId().brand<"DevFindingId">()
export const contractDocumentIdSchema = nonEmptyId().brand<"ContractDocumentId">()
export const missionPhaseIdField = (message?: string) =>
  nonEmptyId(message).brand<"MissionPhaseId">()
export const missionPhaseIdSchema = missionPhaseIdField()
export const activityReportIdSchema = nonEmptyId().brand<"ActivityReportId">()
export const activityReportDocumentIdSchema = nonEmptyId().brand<"ActivityReportDocumentId">()
export const companyToolIdSchema = nonEmptyId().brand<"CompanyToolId">()
export const workstreamIdSchema = nonEmptyId().brand<"WorkstreamId">()
export const workstreamEpicIdSchema = nonEmptyId().brand<"WorkstreamEpicId">()
export const workstreamTaskIdSchema = nonEmptyId().brand<"WorkstreamTaskId">()
export const workstreamOpenPointIdSchema = nonEmptyId().brand<"WorkstreamOpenPointId">()
export const workstreamNoteIdSchema = nonEmptyId().brand<"WorkstreamNoteId">()
export const engagementNoteIdSchema = nonEmptyId().brand<"EngagementNoteId">()
export const invoiceIdSchema = nonEmptyId().brand<"InvoiceId">()
export const accountingRateIdSchema = nonEmptyId().brand<"AccountingRateId">()
export const urssafDeclarationIdSchema = nonEmptyId().brand<"UrssafDeclarationId">()
export const vatDeclarationIdSchema = nonEmptyId().brand<"VatDeclarationId">()
export const publisherIdSchema = nonEmptyId().brand<"PublisherId">()
export const purchaseIdSchema = nonEmptyId().brand<"PurchaseId">()
export const expenseIdSchema = nonEmptyId().brand<"ExpenseId">()
export const loanIdSchema = nonEmptyId().brand<"LoanId">()
export const loanPhaseIdSchema = nonEmptyId().brand<"LoanPhaseId">()
export const loanBalanceIdSchema = nonEmptyId().brand<"LoanBalanceId">()
export const loanDocumentIdSchema = nonEmptyId().brand<"LoanDocumentId">()
export const placementIdField = (message?: string) => nonEmptyId(message).brand<"PlacementId">()
export const placementIdSchema = placementIdField()
export const placementStatementIdSchema = nonEmptyId().brand<"PlacementStatementId">()
export const bankAccountIdSchema = nonEmptyId().brand<"BankAccountId">()
export const forecastScenarioIdSchema = nonEmptyId().brand<"ForecastScenarioId">()

export type PersonId = z.infer<typeof personIdSchema>
export type CompanyId = z.infer<typeof companyIdSchema>
export type OpportunityId = z.infer<typeof opportunityIdSchema>
export type ProspectingActionId = z.infer<typeof prospectingActionIdSchema>
export type InterviewId = z.infer<typeof interviewIdSchema>
export type SignalId = z.infer<typeof signalIdSchema>
export type SourcingCandidateId = z.infer<typeof sourcingCandidateIdSchema>
export type WeeklyReviewId = z.infer<typeof weeklyReviewIdSchema>
export type AssistantConversationId = z.infer<typeof assistantConversationIdSchema>
export type TagId = z.infer<typeof tagIdSchema>
export type ProjectId = z.infer<typeof projectIdSchema>
export type DevProjectId = z.infer<typeof devProjectIdSchema>
export type DevCardId = z.infer<typeof devCardIdSchema>
export type DevAuditId = z.infer<typeof devAuditIdSchema>
export type DevSpecSessionId = z.infer<typeof devSpecSessionIdSchema>
export type DevFindingId = z.infer<typeof devFindingIdSchema>
export type ContractDocumentId = z.infer<typeof contractDocumentIdSchema>
export type MissionPhaseId = z.infer<typeof missionPhaseIdSchema>
export type ActivityReportId = z.infer<typeof activityReportIdSchema>
export type ActivityReportDocumentId = z.infer<typeof activityReportDocumentIdSchema>
export type CompanyToolId = z.infer<typeof companyToolIdSchema>
export type WorkstreamId = z.infer<typeof workstreamIdSchema>
export type WorkstreamEpicId = z.infer<typeof workstreamEpicIdSchema>
export type WorkstreamTaskId = z.infer<typeof workstreamTaskIdSchema>
export type WorkstreamOpenPointId = z.infer<typeof workstreamOpenPointIdSchema>
export type WorkstreamNoteId = z.infer<typeof workstreamNoteIdSchema>
export type EngagementNoteId = z.infer<typeof engagementNoteIdSchema>
export type InvoiceId = z.infer<typeof invoiceIdSchema>
export type AccountingRateId = z.infer<typeof accountingRateIdSchema>
export type UrssafDeclarationId = z.infer<typeof urssafDeclarationIdSchema>
export type VatDeclarationId = z.infer<typeof vatDeclarationIdSchema>
export type PublisherId = z.infer<typeof publisherIdSchema>
export type PurchaseId = z.infer<typeof purchaseIdSchema>
export type ExpenseId = z.infer<typeof expenseIdSchema>
export type LoanId = z.infer<typeof loanIdSchema>
export type LoanPhaseId = z.infer<typeof loanPhaseIdSchema>
export type LoanBalanceId = z.infer<typeof loanBalanceIdSchema>
export type LoanDocumentId = z.infer<typeof loanDocumentIdSchema>
export type PlacementId = z.infer<typeof placementIdSchema>
export type PlacementStatementId = z.infer<typeof placementStatementIdSchema>
export type BankAccountId = z.infer<typeof bankAccountIdSchema>
export type ForecastScenarioId = z.infer<typeof forecastScenarioIdSchema>
