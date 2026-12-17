'use client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
export default function ChatResponse({content}:{content:string}){
 return <div className="chat-response-container"><ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown></div>;
}
