import { describe, it, expect } from 'vitest';
import { stepWorkflowGraph, nextNodeIdFor, renderVars, findStartNode } from '../workflow-engine';
import { chunkText } from '../rag';
import { providerFor } from '../llm';

const graph = {
  nodes: [{ id: 'n1', type: 'llm' }, { id: 'n2', type: 'human_approval' }, { id: 'n3', type: 'send_reply' }],
  edges: [{ source: 'n1', target: 'n2' }, { source: 'n2', target: 'n3' }],
};

describe('durable DAG workflow engine', () => {
  it('pauses at wait/approval node and ignores duplicate resume tokens', () => {
    const first = stepWorkflowGraph(graph, { completedNodeIds: ['n1'], currentNodeId: 'n2', status: 'paused', usedTokens: [] }, 'tok_1');
    expect(first.status).toBe('running');
    expect(first.nextNodeId).toBe('n3');

    const dup = stepWorkflowGraph(graph, { completedNodeIds: ['n1', 'n2'], currentNodeId: 'n3', status: 'completed', usedTokens: ['tok_1'] }, 'tok_1');
    expect(dup.ignoredDuplicate).toBe(true);
  });
  it('stays paused without a token', () => {
    const r = stepWorkflowGraph(graph, { completedNodeIds: ['n1'], currentNodeId: 'n2', status: 'paused', usedTokens: [] });
    expect(r.status).toBe('paused');
    expect(r.nextNodeId).toBe('n2');
  });
  it('completes at the last node', () => {
    const r = stepWorkflowGraph(graph, { completedNodeIds: [], currentNodeId: 'n3', status: 'running', usedTokens: [] });
    expect(r.status).toBe('completed');
  });
  it('routes condition handles and finds the start node', () => {
    const g = { nodes: [{ id: 'a', type: 'condition' }, { id: 'b', type: 'x' }, { id: 'c', type: 'x' }], edges: [{ source: 'a', target: 'b', sourceHandle: 'true' }, { source: 'a', target: 'c', sourceHandle: 'false' }] };
    expect(nextNodeIdFor(g, 'a', 'false')).toBe('c');
    expect(findStartNode(g)).toBe('a');
  });
  it('renders template vars', () => {
    expect(renderVars('Hi {{ name }}!', { name: 'Al' })).toBe('Hi Al!');
  });
});

describe('chunkText', () => {
  it('splits long text and keeps small paragraphs together', () => {
    expect(chunkText('a\n\nb')).toEqual(['a\n\nb']);
    const long = 'x'.repeat(2500);
    const chunks = chunkText(long, 300);
    expect(chunks.length).toBe(3);
    expect(chunks.every((c) => c.length <= 1200)).toBe(true);
  });
  it('returns [] for blank input', () => {
    expect(chunkText('  \n\n ')).toEqual([]);
  });
});

describe('providerFor', () => {
  it('routes by model prefix', () => {
    expect(providerFor('gemini-2.5-flash')).toBe('gemini');
    expect(providerFor('claude-haiku-5-5')).toBe('anthropic');
    expect(providerFor('gpt-4o-mini')).toBe('openai');
  });
});
