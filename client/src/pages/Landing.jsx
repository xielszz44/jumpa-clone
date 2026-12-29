import { Link } from "react-router-dom";

export default function Landing() {
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-between px-6 py-10">
      <div>
        <p className="text-sm font-semibold uppercase tracking-widest text-brand">18+ · Anonim</p>
        <h1 className="mt-4 text-4xl font-black leading-tight">
          Bertemu orang baru,
          <br />
          mulai dari ngobrol.
        </h1>
        <p className="mt-4 text-neutral-600">
          Lawan bicara tidak melihat nama, foto, atau kotamu. Mereka hanya melihat gender dan umurmu.
        </p>

        <div className="mt-10 space-y-3">
          {[
            ["🔒", "Privasi dulu", "Tanpa nama, tanpa foto. Partner cuma lihat gender dan umur."],
            ["🛡️", "Aman dikendalikan", "Lapor atau blokir dari layar chat, tanpa membuka menu."],
            ["🤝", "Berteman kalau cocok", "Ajak berteman selama chat berjalan, lalu lanjut tanpa batas waktu."],
          ].map(([icon, title, desc]) => (
            <div key={title} className="flex gap-3 rounded-2xl border border-neutral-200 p-4">
              <span className="text-2xl">{icon}</span>
              <div>
                <p className="font-semibold">{title}</p>
                <p className="text-sm text-neutral-600">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-10 space-y-3">
        <Link to="/masuk" className="block rounded-2xl bg-brand py-4 text-center font-semibold text-white">
          Masuk dengan Google
        </Link>
        <p className="text-center text-xs text-neutral-500">
          Khusus 18 tahun ke atas. Umur dihitung dari tanggal lahir yang kamu isi setelah masuk.
        </p>
      </div>
    </div>
  );
}
