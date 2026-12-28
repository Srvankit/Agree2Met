import React from 'react';
import ReactDOM from 'react-dom/client';
import { GatewayApp } from './GatewayApp';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GatewayApp />
  </React.StrictMode>,
);
