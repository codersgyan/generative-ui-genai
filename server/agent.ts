import { ChatOpenAI } from '@langchain/openai';
import {
  MemorySaver,
  MessagesAnnotation,
  StateGraph,
} from '@langchain/langgraph';
import { initDB } from './db.ts';
import { initTools } from './tools.ts';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { AIMessage } from 'langchain';

/**
 * Init database
 */

const database = initDB('./expenses.db');
const tools = initTools(database);

/**
 * Initialise the LLM
 */
const llm = new ChatOpenAI({
  model: 'gpt-5-mini',
});

/**
 * Tool node
 */
const toolNode = new ToolNode(tools);

/**
 * Call model node
 */
async function callModel(
  state: typeof MessagesAnnotation.State
) {
  const llmWithToos = llm.bindTools(tools);
  const response = await llmWithToos.invoke([
    {
      role: 'system',
      content: `You are a helpful expense tracking assistant. Current datetime: ${new Date().toISOString()}.
      Call add_expense tool to add the expense to database.
      Call get_expenses tool to get the list of expenses for given date range`,
    },
    ...state.messages,
  ]);

  return { messages: [response] };
}

/**
 * Conditional edge
 */
function shouldContinue(
  state: typeof MessagesAnnotation.State
) {
  const messages = state.messages;
  const lastMessage = messages.at(-1) as AIMessage;

  if (lastMessage.tool_calls?.length) {
    return 'tools';
  }

  return '__end__';
}

function shouldCallModel(
  state: typeof MessagesAnnotation.State
) {
  // todo: change this when chart tool will be implemented
  return 'callModel';
}

/**
 * Graph
 */
const graph = new StateGraph(MessagesAnnotation)
  .addNode('callModel', callModel)
  .addNode('tools', toolNode)
  .addEdge('__start__', 'callModel')
  .addConditionalEdges('callModel', shouldContinue, {
    __end__: '__end__',
    tools: 'tools',
  })
  .addConditionalEdges('tools', shouldCallModel, {
    callModel: 'callModel',
  });

const agent = graph.compile({
  checkpointer: new MemorySaver(),
});

async function main() {
  const response = await agent.invoke(
    {
      messages: [
        {
          role: 'user',
          content: 'How much i have spent this month?',
        },
      ],
    },
    { configurable: { thread_id: '1' } }
  );

  console.log(JSON.stringify(response, null, 2));
}

main();
