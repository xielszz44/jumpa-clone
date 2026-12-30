import { Link } from "react-router-dom";
import { Icon } from "../components/Icons.jsx";
import InstallPrompt from "../components/InstallPrompt.jsx";

const FEATURES = [
  { icon: <Icon.Lock size={22} />, title: "Privasi dulu", desc: "Tanpa nama, tanpa foto. Partner cuma lihat gender dan umur." },
  { icon: <Icon.Shield size={22} />, title: "Aman dikendalikan", desc: "Lapor atau blokir langsung dari layar chat, kapan saja." },
  { icon: <Icon.Users size={22} />, title: "Berteman kalau cocok", desc: "Ajak berteman selama chat berjalan, lalu lanjut tanpa batas waktu." },
];

export default function Landing() {
  return (
    <div className="app-backdrop min-h-full">
      <div className="mx-auto flex min-h-full max-w-md flex-col justify-between px-6 py-10 sm:py-12">
        <div className="animate-fade-up">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-brand">
            <Icon.Spark size={13} /> 18+ · Anonim
          </span>

          <div className="mt-6 flex items-center gap-3">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-float">
              <Icon.Heart size={28} />
            </span>
            <div>
              <p className="text-2xl font-black tracking-tight">NgobrolYuk</p>
              <p className="text-xs text-neutral-500">ngobrol dulu, kenal kemudian</p>
            </div>
          </div>

          <h1 className="mt-7 text-[34px] font-black leading-[1.1] tracking-tight">
            Bertemu orang baru,
            <br />
            mulai dari <span className="text-brand">ngobrol.</span>
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-neutral-600">
            Lawan bicara tidak melihat nama, foto, atau kotamu. Mereka hanya melihat gender dan umurmu.
          </p>

          <div className="mt-8 space-y-2.5">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="flex items-start gap-3.5 rounded-2xl border border-neutral-200/80 bg-white/80 p-4 backdrop-blur"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand">
                  {f.icon}
                </span>
                <div>
                  <p className="text-sm font-bold">{f.title}</p>
                  <p className="mt-0.5 text-[13px] leading-snug text-neutral-500">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 animate-fade-up space-y-3">
          <InstallPrompt />
          <Link
            to="/masuk"
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-[15px] font-bold text-white shadow-float transition hover:bg-brand-600 active:scale-[0.99]"
          >
            Masuk dengan Google
          </Link>
          <p className="mt-3 text-center text-xs leading-relaxed text-neutral-500">
            Khusus 18 tahun ke atas. Umur dihitung dari tanggal lahir yang kamu isi setelah masuk.
          </p>
        </div>
      </div>
    </div>
  );
}
