import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/fraunces';
import './fonts/sc.css';
import './styles.css';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// 桌上说话的字只在牌局里用：等首页自己要的都到了再取，免得第一句话先露一下别的字体
addEventListener('load', () => void document.fonts?.load("1em 'Smiley Sans'", '换A'));

// 界面用不到的字（多半是玩家昵称）：规则太长，页面出来以后再要
void import('./fonts/sc-rest.css');
