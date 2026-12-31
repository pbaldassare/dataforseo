-- Spazio separato per le analisi SEO, GEO e AEO delle attività locali.
-- anon, authenticated e service_role non hanno permessi: da fuori si entra solo dalla funzione «dataforseo».
create schema dataforseo;
comment on schema dataforseo is 'Analisi SEO, GEO e AEO delle attività locali. Lo usa solo il progetto dataforseo.';
revoke all on schema dataforseo from public;

-- La funzione lavora con questo ruolo: vede soltanto questo schema, quindi un suo errore non può toccare le altre app del progetto.
create role dataforseo_app nologin;
grant dataforseo_app to postgres with inherit false, set true;
grant usage on schema dataforseo to dataforseo_app;

-- Chi può usare l'app: account già esistenti nel progetto, aggiunti a mano.
create table dataforseo.amministratori (utente uuid primary key);

create table dataforseo.impostazioni (
  unica boolean primary key default true check (unica),
  nome text not null default '',
  telefono text not null default '',
  presentazione text not null default '',
  email text not null default '',
  mittente text not null default '',
  link text not null default '',
  limite_usd numeric not null default 1 check (limite_usd between 0 and 1000)
);
insert into dataforseo.impostazioni default values;

create table dataforseo.attivita (
  id text primary key,
  nome text not null,
  comune text not null,
  settore text not null,
  categoria text,
  indirizzo text,
  telefono text,
  cellulare text,
  email text,
  -- Trovati sul sito dall'analisi. Un indirizzo pubblico non è un consenso: per scrivere serve una riga in «consensi».
  cellulare_sito text,
  email_sito text,
  sito text,
  stato_sito text,
  catena boolean not null,
  lat double precision not null,
  lon double precision not null,
  affidabilita real,
  fonte text,
  -- NULL = non ancora letto. Un elenco vuoto indica che Overture non riporta profili.
  social_overture jsonb
);

create table dataforseo.analisi (
  attivita_id text not null references dataforseo.attivita,
  giorno date not null default current_date,
  seo smallint not null,
  geo smallint not null,
  aeo smallint not null,
  controlli jsonb not null,
  primary key (attivita_id, giorno)
);

create view dataforseo.ultime_analisi with (security_invoker = on) as
select distinct on (attivita_id) * from dataforseo.analisi order by attivita_id, giorno desc;

-- La riga nasce prima della chiamata con il costo previsto, così due ricerche insieme non superano il limite.
-- risultati vuoto = ricerca in corso o interrotta.
create table dataforseo.ricerche (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('mappa', 'google', 'chatgpt', 'gemini', 'claude', 'volumi')),
  parola text not null,
  costo numeric not null,
  gemini_task uuid check (gemini_task is null or tipo = 'gemini'),
  risultati jsonb,
  creata_il timestamptz not null default now()
);
create index on dataforseo.ricerche (parola, tipo, creata_il desc);

-- Prova del consenso: non si cancella e non si riscrive. Senza una riga valida nessuna mail parte.
create table dataforseo.consensi (
  id bigint generated always as identity primary key,
  attivita_id text not null references dataforseo.attivita,
  -- Vale solo per il canale indicato: email, WhatsApp o tutti e due.
  email text,
  cellulare text,
  come text not null,
  dato_il date not null check (dato_il <= current_date),
  revocato_il date,
  check (email is not null or cellulare is not null)
);
create index on dataforseo.consensi (attivita_id);

create table dataforseo.invii (
  consenso_id bigint not null references dataforseo.consensi,
  giorno date not null default current_date,
  oggetto text not null,
  primary key (consenso_id, giorno)
);

-- A che punto è il contatto con ogni attività. Senza riga = da contattare. Sta fuori da «attivita» perché l'importazione la riscrive.
create table dataforseo.contatti (
  attivita_id text primary key references dataforseo.attivita,
  stato text not null check (stato in ('da_contattare', 'contattata', 'interessata', 'cliente', 'no')),
  note text not null default '',
  richiamo date,
  aggiornato_il timestamptz not null default now()
);

-- I report fatti per ogni attività: i dati raccolti e il PDF. Si scrivono solo dal PC («npm run salva»), l'app li legge soltanto.
create table dataforseo.report (
  attivita_id text not null references dataforseo.attivita,
  giorno date not null default current_date,
  dati jsonb not null,
  pdf bytea,
  primary key (attivita_id, giorno)
);

-- Nessun permesso di cancellare.
grant select on all tables in schema dataforseo to dataforseo_app;
grant insert on dataforseo.analisi, dataforseo.ricerche, dataforseo.consensi, dataforseo.invii, dataforseo.contatti to dataforseo_app;
grant update on dataforseo.analisi, dataforseo.ricerche, dataforseo.impostazioni, dataforseo.contatti to dataforseo_app;
grant update (stato_sito, cellulare_sito, email_sito) on dataforseo.attivita to dataforseo_app;
grant update (revocato_il) on dataforseo.consensi to dataforseo_app;

alter table dataforseo.amministratori enable row level security;
alter table dataforseo.impostazioni enable row level security;
alter table dataforseo.attivita enable row level security;
alter table dataforseo.analisi enable row level security;
alter table dataforseo.ricerche enable row level security;
alter table dataforseo.consensi enable row level security;
alter table dataforseo.invii enable row level security;
alter table dataforseo.contatti enable row level security;
alter table dataforseo.report enable row level security;
create policy app on dataforseo.amministratori for select to dataforseo_app using (true);
create policy app on dataforseo.impostazioni to dataforseo_app using (true) with check (true);
create policy app on dataforseo.attivita to dataforseo_app using (true) with check (true);
create policy app on dataforseo.analisi to dataforseo_app using (true) with check (true);
create policy app on dataforseo.ricerche to dataforseo_app using (true) with check (true);
create policy app on dataforseo.consensi to dataforseo_app using (true) with check (true);
create policy app on dataforseo.invii to dataforseo_app using (true) with check (true);
create policy app on dataforseo.contatti to dataforseo_app using (true) with check (true);
create policy app on dataforseo.report for select to dataforseo_app using (true);
