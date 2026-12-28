import { useState } from 'react';
import { Avatar, Icon, Picture } from '../components/art';
import { BackBar, LocationButton, MediaInput, Notice, StatusTag, ago } from '../components/ui';
import { VoiceNote, VoiceNoteInput } from '../components/voice';
import { isVideo } from '../components/media';
import type { MaterialsDraft } from '../domain/actions';
import { clientFeePercent, formatNaira, planCharge, vendorOption } from '../domain/rules';
import type { Job, SupplyOffer, Vendor } from '../domain/types';
import { useApp } from '../store/store';
import { PayHow } from './client';
import { SupplyPanel } from './supply';

const UNITS = ['piece', 'bag', 'block', 'bundle', 'carton', 'length', 'litre', 'gallon', 'roll', 'sheet', 'metre', 'ton', 'trip', 'set', 'pair', 'kg'];
type Row = { name: string; qty: string; unit: string; spec: string };
const blank = (): Row => ({ name: '', qty: '1', unit: 'piece', spec: '' });

/** The client buys materials only: list, photos, delivery address, and whether a representative finds the best offer. */
export function BuyMaterials({ vendorId, postId, item }: { vendorId?: string; postId?: string; item?: { name: string; unit: string } }) {
  const { state, user, dispatch, go } = useApp();
  const vendor = vendorId ? (state.users[vendorId] as Vendor | undefined) : undefined;
  const [title, setTitle] = useState(item ? item.name : '');
  const units = item?.unit.trim() && !UNITS.includes(item.unit.trim().toLowerCase()) ? [item.unit.trim().toLowerCase(), ...UNITS] : UNITS;
  const [rows, setRows] = useState<Row[]>(() => [item ? { ...blank(), name: item.name, unit: item.unit.trim().toLowerCase() || 'piece' } : blank()]);
  const [desc, setDesc] = useState('');
  const [voiceNote, setVoiceNote] = useState<string | undefined>();
  const [addr, setAddr] = useState(user!.area);
  const [geo, setGeo] = useState<MaterialsDraft['geo']>();
  const [media, setMedia] = useState<string[]>([]);
  const [withRep, setWithRep] = useState<boolean | null>(vendor ? false : null);
  const setRow = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const send = () => {
    const draft: MaterialsDraft = {
      title,
      desc,
      addr,
      media,
      ...(voiceNote ? { voiceNote } : {}),
      ...(geo ? { geo } : {}),
      lines: rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name, qty: Number(r.qty.replace(/\D/g, '')) || 0, unit: r.unit, spec: r.spec })),
      withRep: !!withRep,
      ...(vendor ? { vendorId: vendor.id, ...(postId ? { postId } : {}) } : {}),
    };
    const next = dispatch({ type: 'postMaterials', draft }, vendor ? `Sent to ${vendor.name}.` : withRep ? 'Sent. Your Allyfe representative will send you the best offer.' : 'Sent. Vendors across Nigeria are pricing it.');
    if (next) go({ name: 'job', jobId: next.jobs[0].id });
  };

  return (
    <>
      <BackBar label="Cancel" />
      <h2>{vendor ? `Buy from ${vendor.name}` : 'Buy materials'}</h2>
      <p className="sub">
        {vendor
          ? `${vendor.name} (${vendor.market}, ${vendor.city}) sends you a price with delivery. You pay through Allyfe, and the vendor is paid only when you confirm it arrived.`
          : 'No artisan needed. Tell vendors what you want: verified vendors anywhere in Nigeria send their prices with delivery.'}
      </p>

      <label className="f" htmlFor="mtitle">
        What are you buying?
      </label>
      <input id="mtitle" type="text" value={title} maxLength={80} placeholder="e.g. Cement and blocks for my fence" onChange={(e) => setTitle(e.target.value)} />

      <label className="f">Items</label>
      <div className="list">
        {rows.map((r, i) => (
          <div className="card m-item" key={i}>
            <div className="between">
              <b className="t13">Item {i + 1}</b>
              {rows.length > 1 && (
                <button className="link small" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove item ${i + 1}`}>
                  Remove
                </button>
              )}
            </div>
            <input type="text" aria-label={`Item ${i + 1} name`} value={r.name} maxLength={80} placeholder="e.g. Dangote cement 50 kg" onChange={(e) => setRow(i, { name: e.target.value })} />
            <div className="m-qty">
              <input type="text" inputMode="numeric" aria-label={`Item ${i + 1} quantity`} value={r.qty} onChange={(e) => setRow(i, { qty: e.target.value.replace(/\D/g, '') })} />
              <select aria-label={`Item ${i + 1} unit`} value={r.unit} onChange={(e) => setRow(i, { unit: e.target.value })}>
                {units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                    {Number(r.qty) === 1 ? '' : 's'}
                  </option>
                ))}
              </select>
            </div>
            <input type="text" aria-label={`Item ${i + 1} details`} value={r.spec} maxLength={160} placeholder="Brand, size, colour… (optional)" onChange={(e) => setRow(i, { spec: e.target.value })} />
          </div>
        ))}
      </div>
      {rows.length < 30 && (
        <button className="btn secondary mt8" onClick={() => setRows([...rows, blank()])}>
          + Add another item
        </button>
      )}

      <label className="f" htmlFor="mdesc">
        Anything else vendors should know? <em>(optional)</em>
      </label>
      <textarea id="mdesc" value={desc} maxLength={1000} placeholder="e.g. Deliver to the gate, the road is narrow. I need it by Friday." onChange={(e) => setDesc(e.target.value)} />
      <label className="f">
        Prefer talking? <em>(optional)</em>
      </label>
      <VoiceNoteInput value={voiceNote} onChange={setVoiceNote} />

      <label className="f">
        Photos <em>(optional: what you have now, or what you want)</em>
      </label>
      <div className="thumbs">
        {media.map((m, i) => (
          <div key={i} className="thumb">
            <Picture src={m} />
            {isVideo(m) && <span className="vid-tag">▶</span>}
            <button className="x" onClick={() => setMedia(media.filter((_, j) => j !== i))} aria-label="Remove">
              ×
            </button>
          </div>
        ))}
        {media.length < 5 && (
          <MediaInput video label="Add a photo" onMedia={(m) => setMedia([...media, m])} className="thumb add">
            <Icon name="camera" size={20} />
          </MediaInput>
        )}
      </div>

      <label className="f" htmlFor="maddr">
        Delivery address <em>(shared only with the vendor you buy from)</em>
      </label>
      <input id="maddr" type="text" value={addr} placeholder="House number, street, area and a landmark" onChange={(e) => setAddr(e.target.value)} />
      <LocationButton value={geo} onChange={setGeo} />

      {!vendor && (
        <>
          <label className="f">Do you want an Allyfe representative?</label>
          <div className="supply-choice" role="radiogroup" aria-label="Do you want an Allyfe representative?">
            <button role="radio" aria-checked={withRep === true} className={'card' + (withRep === true ? ' on' : '')} onClick={() => setWithRep(true)}>
              <b className="t14">Yes, find me the best</b>
              <span className="small">A representative compares every vendor</span>
            </button>
            <button role="radio" aria-checked={withRep === false} className={'card' + (withRep === false ? ' on' : '')} onClick={() => setWithRep(false)}>
              <b className="t14">No, I'll choose</b>
              <span className="small">See every vendor's price and buy</span>
            </button>
          </div>
          {withRep === true && (
            <Notice tone="info" icon="★">
              Our representative will send you the best price and quality of the product, after checking every vendor's offer, brand and delivery. You pay one total; nothing is bought until you do.
            </Notice>
          )}
          {withRep === false && (
            <Notice tone="info" icon="ℹ">
              Vendors send their prices with delivery to you. Compare them, check each vendor's rating, and buy from the one you like.
            </Notice>
          )}
        </>
      )}

      <div className="card mt12">
        <b className="t13">How paying works</b>
        <ul className="small m0 steps-list">
          <li>Nothing to pay now. Vendors send their price for each item and their delivery fee.</li>
          <li>You pay through Allyfe: the materials, delivery and Allyfe's {clientFeePercent('Basic')} service fee.</li>
          <li>The vendor delivers. Check everything, then tap “I've received it”: only then is the vendor paid. Wrong items? Refuse them and you aren't charged.</li>
        </ul>
      </div>
      <button className="btn primary mt12" disabled={!vendor && withRep === null} onClick={send}>
        {vendor ? `Ask ${vendor.name} for a price` : withRep === true ? 'Send to my representative' : 'Send to vendors'}
      </button>
    </>
  );
}

/** The client's page for a materials order. */
export function MaterialsOrder({ job: j }: { job: Job }) {
  const { state, dispatch } = useApp();
  const sp = j.supply!;
  const m = j.materials!;
  const direct = !m.withRep;
  const asked = m.vendorId ? (state.users[m.vendorId] as Vendor | undefined) : undefined;
  const offers = direct && !sp.plan ? sp.offers.filter((o) => o.status === 'active') : [];
  const anyOrder = sp.orders.some((o) => o.status !== 'cancelled' && o.status !== 'declined');
  const cancellable = j.status === 'awarded' && !anyOrder;
  return (
    <>
      <BackBar label="My projects" />
      <div className="between">
        <h2 className="m0">{j.title}</h2>
        <StatusTag job={j} />
      </div>
      <p className="sub">
        Materials order {sp.ref} · {asked ? `asked of ${asked.name}` : direct ? 'you choose the vendor' : 'your Allyfe representative finds the best offer'} · posted {ago(j.createdAt)}
      </p>
      {(j.desc || j.voiceNote || j.media.length > 0) && (
        <div className="card">
          {j.desc && <p className="m0">{j.desc}</p>}
          {j.voiceNote && <VoiceNote src={j.voiceNote} mine />}
          {j.media.length > 0 && (
            <div className="thumbs mt8">
              {j.media.map((x, i) => (
                <div key={i} className="thumb">
                  <Picture src={x} />
                </div>
              ))}
            </div>
          )}
          <div className="small mt6">Delivery to {j.addr}</div>
        </div>
      )}
      {direct && j.status === 'awarded' && !sp.plan && <DirectOffers job={j} offers={offers} asked={asked} />}
      <SupplyPanel job={j} viewer="client" />
      {cancellable && (
        <button className="btn secondary mt12" onClick={() => confirm('Cancel this materials order? Vendors are told.') && dispatch({ type: 'cancelJob', jobId: j.id }, 'Order cancelled.')}>
          Cancel order
        </button>
      )}
    </>
  );
}

/** Without a representative: every vendor's price, cheapest first, each with a Buy button. */
function DirectOffers({ job: j, offers, asked }: { job: Job; offers: SupplyOffer[]; asked?: Vendor }) {
  const { state, dispatch } = useApp();
  const sp = j.supply!;
  const ranked = offers
    .map((o) => ({ o, opt: vendorOption(sp, o.vendorId) }))
    .filter((x) => x.opt)
    .sort((a, b) => Number(b.opt!.complete) - Number(a.opt!.complete) || a.opt!.total - b.opt!.total);
  if (!ranked.length)
    return (
      <div className="focus mt12">
        <h4>Waiting for prices</h4>
        <p>{asked ? `${asked.name} has been asked for a price with delivery. You'll get an alert when it arrives.` : "Verified vendors across Nigeria have been asked. You'll get an alert as each price comes in."}</p>
      </div>
    );
  return (
    <>
      <h3>
        {ranked.length} price{ranked.length > 1 ? 's' : ''} from vendors
      </h3>
      <div className="list">
        {ranked.map(({ o, opt }, i) => {
          const v = state.users[o.vendorId] as Vendor | undefined;
          const due = planCharge(j, opt!.total);
          return (
            <div className={'card offer-pick' + (i === 0 && opt!.complete ? ' best' : '')} key={o.id}>
              <div className="between">
                <span className="row gap8">
                  {v && <Avatar spec={v.avatar} size={36} />}
                  <span>
                    <b className="t14">{v?.name ?? 'Vendor'}</b>
                    <span className="small block">
                      {v?.market}, {v?.city}
                    </span>
                  </span>
                </span>
                {i === 0 && opt!.complete && <span className="tag good xs">Best price</span>}
              </div>
              <div className="quote mt6">
                {opt!.allocations.map((a) => {
                  const l = sp.lines.find((x) => x.id === a.lineId)!;
                  return (
                    <div className="q-row" key={a.lineId}>
                      <span>
                        {a.substitute ? (
                          <>
                            <b className="warn-ink">Instead:</b> {a.substitute}
                            <small>for {l.name}</small>
                          </>
                        ) : (
                          l.name
                        )}
                        <small>
                          {a.qty} × {formatNaira(a.unitPrice)}
                        </small>
                      </span>
                      <b>{formatNaira(a.qty * a.unitPrice)}</b>
                    </div>
                  );
                })}
                <div className="q-row sub">
                  <span>Delivery to you · {o.deliveryDays === 0 ? 'same day' : `within ${o.deliveryDays} day${o.deliveryDays > 1 ? 's' : ''}`}</span>
                  <b>{o.deliveryFee ? formatNaira(o.deliveryFee) : 'Free'}</b>
                </div>
                <div className="q-row sub">
                  <span>Allyfe service fee ({clientFeePercent(j.tier)})</span>
                  <b>{formatNaira(due.fee)}</b>
                </div>
                <div className="q-row tot pay">
                  <span>{opt!.complete ? 'You pay' : `You pay · ${opt!.uncovered.length} item${opt!.uncovered.length > 1 ? 's' : ''} not included`}</span>
                  <b>{formatNaira(due.due)}</b>
                </div>
              </div>
              {o.note && <p className="small mt6">“{o.note}”</p>}
              {opt!.substitutions > 0 && <p className="small warn-ink mt6">This vendor offers something different for {opt!.substitutions} item{opt!.substitutions > 1 ? 's' : ''}. Check it before you buy.</p>}
              <PayHow due={due.due} />
              <button className="btn primary mt8" onClick={() => dispatch({ type: 'buyOffer', jobId: j.id, vendorId: o.vendorId }, `${formatNaira(due.due)} paid into Allyfe. ${v?.name ?? 'The vendor'} is preparing your order.`)}>
                Buy from {v?.name ?? 'this vendor'} · {formatNaira(due.due)}
              </button>
            </div>
          );
        })}
      </div>
      <p className="small mt8">Allyfe holds your money and pays the vendor only when you confirm the delivery.</p>
    </>
  );
}
