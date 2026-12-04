import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import {loadSupabaseConfig} from './supabaseClient';
import './styles.css';
import './mobile.css';
loadSupabaseConfig().finally(()=>{
  createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
});
