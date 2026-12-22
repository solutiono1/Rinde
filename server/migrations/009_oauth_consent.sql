-- Did the person tick the box before they were sent to Google?
--
-- Consent has to be taken before the account exists, and the only thing that
-- survives the round trip to Google is the state row. So the answer rides
-- along in it, and the callback refuses to create a new account without one.

alter table oauth_states add column if not exists consented boolean not null default false;
