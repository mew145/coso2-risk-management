import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { Loader2, Plus, Search, Pencil, Trash2, X } from 'lucide-react';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { ApiResponse, PaginatedResult, Client } from '../../types/index.js';

const cs = z.object({
  businessName: z.string().min(2, 'Min 2 caracteres'),
  nit: z.string().min(1, 'Requerido'),
  address: z.string().min(1, 'Requerido'),
  sector: z.string().min(1, 'Requerido'),
  contactPerson: z.string().min(1, 'Requerido'),
  phone: z.string().min(1, 'Requerido'),
  email: z.string().email('Email invalido'),
});
type CI = z.infer<typeof cs>;

export default function ClientsPage() {
  const { user } = useAuthStore();
  const cm = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const [cl, setCl] = useState<Client[]>([]);
  const [tc, setTc] = useState(0);
  const [nc, setNc] = useState<string | null>(null);
  const [cu, setCu] = useState<(string | undefined)[]>([undefined]);
  const [cp, setCp] = useState(0);
  const [ld, setLd] = useState(true);
  const [er, setEr] = useState<string | null>(null);
  const [se, setSe] = useState('');
  const [sc, setSc] = useState(false);
  const [ed, setEd] = useState<Client | null>(null);
  const [dl, setDl] = useState<Client | null>(null);
  const PS = 25;

  const fc = useCallback(async (c?: string) => {
    setLd(true); setEr(null);
    try {
      const p = new URLSearchParams();
      if (c) p.set('cursor', c);
      p.set('limit', String(PS));
      if (se.trim()) p.set('search', se.trim());
      const { data } = await api.get<ApiResponse<PaginatedResult<Client>>>('/clients?' + p);
      if (data.success && data.data) {
        setCl(data.data.items); setTc(data.data.totalCount); setNc(data.data.nextCursor);
      }
    } catch { setEr('Error al cargar empresas'); }
    finally { setLd(false); }
  }, [se]);

  useEffect(() => { setCu([undefined]); setCp(0); fc(); }, [fc]);

  const gn = () => { if (!nc) return; const n = [...cu]; if (!n[cp + 1]) n[cp + 1] = nc; setCu(n); setCp(p => p + 1); fc(nc); };
  const gp = () => { if (cp === 0) return; setCp(p => p - 1); fc(cu[cp - 1]); };

  const hd = async () => {
    if (!dl) return;
    try { await api.delete('/clients/' + dl.id); setDl(null); fc(cu[cp]); }
    catch (e: unknown) { setEr((e as any)?.response?.data?.message ?? 'Error'); setDl(null); }
  };

  const tp = Math.ceil(tc / PS);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Empresas Cliente</h1>
          <p className="text-sm text-muted-foreground">Gestion ({tc} total)</p>
        </div>
        {cm && <Button onClick={() => setSc(true)} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90" size="lg"><Plus className="size-4" />Nueva Empresa</Button>}
      </div>
      <Card><CardContent className="pt-6"><Label htmlFor="s">Buscar</Label><div className="relative mt-1"><Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="s" placeholder="Buscar..." value={se} onChange={e => setSe(e.target.value)} className="pl-9" /></div></CardContent></Card>
      {er && <ErrorMessage message={er} />}
      <Card><CardContent className="p-0">
        {ld ? <div className="flex items-center justify-center py-12"><LoadingSpinner size="lg" /></div>
          : cl.length === 0 ? <div className="py-12 text-center text-muted-foreground">No se encontraron empresas</div>
          : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b bg-muted/50">
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Razon Social</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">NIT</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Sector</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Contacto</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Email</th>
            {cm && <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>}
          </tr></thead><tbody>{cl.map(c => (
            <tr key={c.id} className="border-b last:border-b-0 hover:bg-muted/30">
              <td className="px-4 py-3 font-medium"><Link to={`/clients/${c.id}`} className="hover:underline text-[#1B3A5C] dark:text-[#E8A838]">{c.businessName}</Link></td>
              <td className="px-4 py-3 text-muted-foreground">{c.nit}</td>
              <td className="px-4 py-3 text-muted-foreground">{c.sector}</td>
              <td className="px-4 py-3 text-muted-foreground">{c.contactPerson}</td>
              <td className="px-4 py-3 text-muted-foreground">{c.email}</td>
              {cm && <td className="px-4 py-3"><div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon-sm" onClick={() => setEd(c)}><Pencil className="size-4" /></Button>
                <Button variant="ghost" size="icon-sm" onClick={() => setDl(c)}><Trash2 className="size-4 text-red-500" /></Button>
              </div></td>}
            </tr>
          ))}</tbody></table></div>}
        {tc > 0 && <div className="flex items-center justify-between border-t px-4 py-3">
          <span className="text-sm text-muted-foreground">Pag {cp + 1} de {tp || 1}</span>
          <div className="flex gap-2"><Button variant="outline" size="sm" onClick={gp} disabled={cp === 0}>Anterior</Button><Button variant="outline" size="sm" onClick={gn} disabled={!nc}>Siguiente</Button></div>
        </div>}
      </CardContent></Card>
      {sc && <FM onClose={() => setSc(false)} onSuccess={() => { setSc(false); setCu([undefined]); setCp(0); fc(); }} />}
      {ed && <FM client={ed} onClose={() => setEd(null)} onSuccess={() => { setEd(null); fc(cu[cp]); }} />}
      {dl && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={e => { if (e.target === e.currentTarget) setDl(null); }} role="dialog" aria-modal="true"><div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg"><h2 className="text-lg font-semibold">Eliminar empresa</h2><p className="mt-2 text-sm text-muted-foreground">Seguro que desea eliminar {dl.businessName}?</p><div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={() => setDl(null)}>Cancelar</Button><Button variant="destructive" onClick={hd}>Eliminar</Button></div></div></div>}
    </div>
  );
}

function FM({ client, onClose, onSuccess }: { client?: Client; onClose: () => void; onSuccess: () => void }) {
  const ie = !!client;
  const [sb, setSb] = useState(false);
  const [ae, setAe] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm<CI>({
    resolver: zodResolver(cs),
    defaultValues: client ? { businessName: client.businessName, nit: client.nit, address: client.address ?? '', sector: client.sector ?? '', contactPerson: client.contactPerson ?? '', phone: client.phone ?? '', email: client.email ?? '' } : {},
  });
  const os = async (d: CI) => {
    setSb(true); setAe(null);
    try {
      if (ie) await api.put('/clients/' + client.id, d);
      else await api.post('/clients', d);
      onSuccess();
    } catch (e: unknown) { setAe((e as any)?.response?.data?.message ?? 'Error'); }
    finally { setSb(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={e => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-lg max-h-[90vh] overflow-y-auto">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{ie ? 'Editar Empresa' : 'Nueva Empresa'}</h2><button onClick={onClose} aria-label="Cerrar"><X className="size-5" /></button></div>
        {ae && <ErrorMessage message={ae} className="mb-4" />}
        <form onSubmit={handleSubmit(os)} className="space-y-4">
          <div><Label htmlFor="bn">Razon Social *</Label><Input id="bn" {...register('businessName')} className="mt-1" />{errors.businessName && <p className="mt-1 text-xs text-red-600">{errors.businessName.message}</p>}</div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label htmlFor="ni">NIT *</Label><Input id="ni" {...register('nit')} className="mt-1" />{errors.nit && <p className="mt-1 text-xs text-red-600">{errors.nit.message}</p>}</div>
            <div><Label htmlFor="se">Sector *</Label><Input id="se" {...register('sector')} className="mt-1" />{errors.sector && <p className="mt-1 text-xs text-red-600">{errors.sector.message}</p>}</div>
          </div>
          <div><Label htmlFor="ad">Direccion *</Label><Input id="ad" {...register('address')} className="mt-1" />{errors.address && <p className="mt-1 text-xs text-red-600">{errors.address.message}</p>}</div>
          <div><Label htmlFor="co">Contacto *</Label><Input id="co" {...register('contactPerson')} className="mt-1" />{errors.contactPerson && <p className="mt-1 text-xs text-red-600">{errors.contactPerson.message}</p>}</div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label htmlFor="ph">Telefono *</Label><Input id="ph" {...register('phone')} className="mt-1" />{errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>}</div>
            <div><Label htmlFor="em">Email *</Label><Input id="em" type="email" {...register('email')} className="mt-1" />{errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}</div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" disabled={sb} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">{sb && <Loader2 className="size-4 animate-spin" />}{ie ? 'Guardar' : 'Crear'}</Button></div>
        </form>
      </div>
    </div>
  );
}
