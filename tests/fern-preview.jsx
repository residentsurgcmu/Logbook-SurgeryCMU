import React from 'react';
import {createRoot} from 'react-dom/client';
import MonthlyEvaluation from '../src/features/MonthlyEvaluation';
import '../src/tokens.css';
import '../src/styles.css';
import '../src/resident.css';
import '../src/mobile-assessment.css';
import '../src/residentCorner.css';
import '../src/mySpace.css';
import '../src/workspaceThemes.css';

import '../src/features/monthly/monthly.css';
import {sample} from './fern-mock';
createRoot(document.querySelector('main')).render(<div className="resident-corner"><MonthlyEvaluation role="admin" userId="fern" selectedMonth="2026-12"/></div>);
document.querySelector('#sample').onclick=()=>{
 const el=document.querySelector('textarea');
 if(!el)return alert('เลือกเดือนธันวาคม 2569 แล้วกลับไปที่ช่องวางตาราง หรือกดเริ่มใหม่');
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,sample);
 el.dispatchEvent(new Event('input',{bubbles:true}));
 el.focus();
};
