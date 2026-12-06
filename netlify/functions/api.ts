import type { Handler, HandlerContext, HandlerEvent, HandlerResponse } from '@netlify/functions';
import serverless from 'serverless-http';
import { createApiApp } from '../../server/app.ts';

const apiApp = createApiApp();
const serverlessHandler = serverless(apiApp);

export const handler: Handler = async (
  event: HandlerEvent,
  context: HandlerContext,
): Promise<HandlerResponse> => {
  return (await serverlessHandler(event, context)) as HandlerResponse;
};
