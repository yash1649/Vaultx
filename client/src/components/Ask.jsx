import { useState } from "react";

// const [ask, modal] = useAsk();  ->  const pw = await ask("Message")  (null if cancelled)
export function useAsk() {
  const [req, setReq] = useState(null);
  const ask = (message, opts = {}) =>
    new Promise((resolve) => setReq({ message, confirm: !!opts.confirm, resolve }));
  const close = (value) => {
    req.resolve(value);
    setReq(null);
  };
  return [ask, req && <AskModal req={req} close={close} />];
}

function AskModal({ req, close }) {
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");

  function submit(e) {
    e.preventDefault();
    if (!pw) return;
    if (req.confirm && pw !== again) return setErr("The two passwords don't match.");
    close(pw);
  }

  return (
    <div className="overlay">
      <form className="modal" onSubmit={submit}>
        <h2>{req.message}</h2>
        <input type="password" placeholder="Extra password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        {req.confirm && (
          <>
            <input type="password" placeholder="Repeat password" value={again} onChange={(e) => setAgain(e.target.value)} />
            <p className="hint">If you forget it, what it protects can't be recovered.</p>
          </>
        )}
        {err && <p className="error">{err}</p>}
        <div className="row">
          <button className="primary">Continue</button>
          <button type="button" className="ghost" onClick={() => close(null)}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
