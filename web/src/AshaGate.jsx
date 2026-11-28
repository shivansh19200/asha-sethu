import React, { useState } from 'react'
import Login from './Login'
import { wipeLocal, flush } from './eco'
import { setMode } from './mode'
import { Logo } from './Side'
import './eco.css'

// Everything on the ASHA side sits behind this. Nothing about houses, visits or follow-ups is loaded until an ASHA signs in.
export default function AshaGate({ onBack }) {
  const [msg, setMsg] = useState('')
  const done = (u) => {
    if (u.role !== 'asha') { wipeLocal(); setMsg('Doctors, supervisors and admins sign in at /#care'); return }
    setMode('asha'); flush()
  }
  return (
    <div className="eco-screen">
      <div className="eco-head"><Logo size={30} /><b className="eco-brand">Asha Sethu</b></div>
      <h1>Sign in</h1>
      {msg && <div role="alert" className="eco-err">{msg}</div>}
      <Login onDone={done} />
      <button className="eco-link" onClick={onBack}>Back</button>
    </div>
  )
}
