-- Forward-only migration: replace 'stripe' with 'razorpay' in public.payment_gateway_provider.
-- Preserves existing data and updates all dependent columns, defaults, and indexes safely.

do $$
begin
  if exists (
    select 1
    from pg_enum e
    join pg_type t on t.oid = e.enumtypid
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public'
      and t.typname = 'payment_gateway_provider'
      and e.enumlabel = 'stripe'
  ) then
    alter type public.payment_gateway_provider rename to payment_gateway_provider_old;

    create type public.payment_gateway_provider as enum (
      'sandbox',
      'razorpay'
    );

    alter table public.payment_gateway_configs
      alter column provider drop default;
    alter table public.payment_transactions
      alter column provider drop default;

    alter table public.payment_gateway_configs
      alter column provider type public.payment_gateway_provider
      using (
        case
          when provider::text = 'stripe' then 'razorpay'
          else provider::text
        end
      )::public.payment_gateway_provider;

    alter table public.payment_transactions
      alter column provider type public.payment_gateway_provider
      using (
        case
          when provider::text = 'stripe' then 'razorpay'
          else provider::text
        end
      )::public.payment_gateway_provider;

    alter table public.payment_webhook_events
      alter column provider type public.payment_gateway_provider
      using (
        case
          when provider::text = 'stripe' then 'razorpay'
          else provider::text
        end
      )::public.payment_gateway_provider;

    alter table public.payment_gateway_configs
      alter column provider set default 'sandbox'::public.payment_gateway_provider;
    alter table public.payment_transactions
      alter column provider set default 'sandbox'::public.payment_gateway_provider;

    drop type public.payment_gateway_provider_old;
  end if;
end;
$$;

notify pgrst, 'reload schema';
