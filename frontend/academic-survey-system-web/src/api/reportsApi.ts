import { apiRequest, apiRequestBlob, type ApiBinaryResponse } from './apiClient';
import type { SurveyReportDto } from '../types/reports';

type UnauthorizedHandler = () => void;

export function getSurveyAssignmentReport(
  surveyAssignmentId: string,
  accessToken: string,
  onUnauthorized: UnauthorizedHandler,
  signal?: AbortSignal
): Promise<SurveyReportDto> {
  return apiRequest<SurveyReportDto>(
    `/api/reports/survey-assignments/${encodeURIComponent(surveyAssignmentId)}`,
    {
      token: accessToken,
      onUnauthorized,
      signal
    }
  );
}

export function downloadSurveyAssignmentReportPdf(
  surveyAssignmentId: string,
  accessToken: string,
  onUnauthorized: UnauthorizedHandler,
  signal?: AbortSignal
): Promise<ApiBinaryResponse> {
  return apiRequestBlob(
    `/api/reports/survey-assignments/${encodeURIComponent(surveyAssignmentId)}/pdf`,
    {
      token: accessToken,
      onUnauthorized,
      signal,
      accept: 'application/pdf'
    }
  );
}

export function downloadCareerReportPdf(
  careerId: string,
  academicCycleId: string,
  accessToken: string,
  onUnauthorized: UnauthorizedHandler,
  signal?: AbortSignal
): Promise<ApiBinaryResponse> {
  const query = new URLSearchParams({ academicCycleId });
  return apiRequestBlob(`/api/reports/careers/${encodeURIComponent(careerId)}/pdf?${query}`, {
    token: accessToken,
    onUnauthorized,
    signal,
    accept: 'application/pdf'
  });
}
