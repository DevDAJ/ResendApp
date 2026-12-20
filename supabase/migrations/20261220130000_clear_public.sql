-- Remove a retired app's leftovers from public; this app lives in the mail schema.
drop trigger if exists on_auth_user_created on auth.users;

drop table if exists
  public.application_keywords,
  public.application_skills,
  public.application_status_history,
  public.cover_letter_versions,
  public.cover_letters,
  public.resume_versions,
  public.resumes,
  public.job_applications,
  public.experiences,
  public.projects,
  public.skills,
  public.companies,
  public.profiles
cascade;

drop function if exists
  public.enforce_status_transition,
  public.handle_new_user,
  public.handle_updated_at,
  public.is_valid_status_transition,
  public.log_initial_application_status,
  public.match_skills
cascade;

notify pgrst, 'reload schema';
