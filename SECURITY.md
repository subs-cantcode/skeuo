# Security Policy

## Supported versions

Currently, only the latest commit on `main` is supported. Older versions are
not receive security updates.

## Reporting a vulnerability

Skeuo is an independent open-source project. If you find a security issue,
please report it privately rather than opening a public issue.

Since v0.3.0 the project includes a Fastify API and PostgreSQL database for
accounts, channels and sessions, alongside the React frontend and browser-local
video library. Report issues through the project's private contact route if one
exists, or open a private security advisory on the repository if that feature is
available.

Please include:

- What you found
- The affected component, page or API endpoint
- Steps to reproduce
- The impact you expect

Please do not reuse posted reports to attack the project, its users, or its
infrastructure.

## What we cover

The project aims to handle, at minimum:

- Input validation on client and server (Zod on API request bodies)
- Argon2id password hashing, hashed session tokens, cookie and CSRF-origin controls
- Authentication and authorization; server-side authorization for shared mutations
  as features move out of browser-local storage
- Safe handling of uploaded files once real uploads exist
- Dependency and supply-chain hygiene

## What we do not promise

This project is developed by volunteers. We cannot guarantee a fix timeline,
compensation, or a response to every report. We will do our best to triage
legitimate reports and to avoid publicly disclosing unfixed issues before a
maintenance release is ready.
