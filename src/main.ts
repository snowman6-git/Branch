import { mount } from 'svelte';
import App from './App.svelte';
import './lib/styles.css';
import { themeCss } from './lib/codeHighlighter';

const style = document.createElement('style');
style.textContent = themeCss;
document.head.appendChild(style);

const app = mount(App, { target: document.getElementById('app')! });
export default app;
