import {
  addSurveyMatrixRow,
  addSurveyQuestion,
  addSurveyQuestionOption,
  setSurveyMatrixRowActive,
  setSurveyQuestionActive,
  setSurveyQuestionOptionActive
} from '../../api/surveysApi';
import type { CreateSurveyQuestionRequest, SurveyQuestionDto, SurveySectionDto } from '../../types/surveys';
import { canQuestionHaveMatrixRows, canQuestionHaveOptions, getNextQuestionOrder } from './surveyUi';

export async function duplicateQuestion(
  surveyId: string,
  section: SurveySectionDto,
  original: SurveyQuestionDto,
  request: CreateSurveyQuestionRequest,
  token: string,
  logout: () => void
): Promise<SurveyQuestionDto> {
  const order = getNextQuestionOrder(section.questions);
  const suffix = ' (copia)';
  const result = await addSurveyQuestion(
    surveyId, section.id,
    { ...request, text: original.text.slice(0, 1000 - suffix.length) + suffix, order },
    token, logout
  );
  const copy = result.sections.find((item) => item.id === section.id)?.questions.find((item) => item.order === order);
  if (!copy) throw new Error('No se encontró la pregunta duplicada.');

  const copyId = copy.id;
  const path = [surveyId, section.id, copyId] as const;
  const options = canQuestionHaveOptions(original) ? original.options : [];
  const rows = canQuestionHaveMatrixRows(original) ? original.matrixRows : [];

  if (options.length || rows.length) {
    // Keep an incomplete copy outside the survey until all compatible answers are saved.
    try {
      await setSurveyQuestionActive(...path, false, token, logout);

      for (const { text, value, order: optionOrder, isActive } of options) {
        const updated = await addSurveyQuestionOption(...path, { text, value, order: optionOrder }, token, logout);
        if (!isActive) {
          const added = findQuestion(updated)?.options.find((item) => item.order === optionOrder);
          if (!added) throw new Error('No se encontró la opción duplicada.');
          await setSurveyQuestionOptionActive(...path, added.id, false, token, logout);
        }
      }

      for (const { text, order: rowOrder, isActive } of rows) {
        const updated = await addSurveyMatrixRow(...path, { text, order: rowOrder }, token, logout);
        if (!isActive) {
          const added = findQuestion(updated)?.matrixRows.find((item) => item.order === rowOrder);
          if (!added) throw new Error('No se encontró la fila duplicada.');
          await setSurveyMatrixRowActive(...path, added.id, false, token, logout);
        }
      }

      await setSurveyQuestionActive(...path, true, token, logout);
    } catch (error) {
      await setSurveyQuestionActive(...path, false, token, logout).catch(() => undefined);
      throw error;
    }
  }

  return copy;

  function findQuestion(survey: typeof result) {
    return survey.sections.find((item) => item.id === section.id)?.questions.find((item) => item.id === copyId);
  }
}

export async function moveQuestion(
  questions: SurveyQuestionDto[],
  question: SurveyQuestionDto,
  neighbor: SurveyQuestionDto,
  getQuestions: () => Promise<SurveyQuestionDto[]>,
  updateOrder: (item: SurveyQuestionDto, order: number) => Promise<unknown>
): Promise<void> {
  const used = new Set(questions.map((item) => item.order));
  let freeOrder = 1;
  while (used.has(freeOrder)) freeOrder++;

  try {
    await updateOrder(question, freeOrder);
    await updateOrder(neighbor, question.order);
    await updateOrder(question, neighbor.order);
  } catch (error) {
    if (await recoverMove().catch(() => false)) return;
    throw error;
  }

  async function recoverMove() {
    // A timed-out request may have reached the server. Check the saved positions before retrying.
    const current = await getQuestions();
    const moved = current.find((item) => item.id === question.id);
    const adjacent = current.find((item) => item.id === neighbor.id);
    if (!moved || !adjacent) return false;
    if (moved.order === neighbor.order && adjacent.order === question.order) return true;

    if (moved.order === freeOrder) {
      if (adjacent.order === question.order) await updateOrder(adjacent, neighbor.order);
      if (adjacent.order === neighbor.order || adjacent.order === question.order) {
        await updateOrder(moved, question.order);
      }
    }

    return false;
  }
}
