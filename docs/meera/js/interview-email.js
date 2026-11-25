// Builds the interview-request email. No DOM, so the page's own form, the bridge's
// interview window and the tests share one set of rules.
//
// A static site has no server, so nothing is sent from here: the recruiter's own email
// app opens with the message drafted, and they press Send there.
import { isIsoDate, withWeekday } from "../lib/matcher.js";

export class InterviewEmail {
  /** Limits, the same as the form's maxlength attributes. */
  static LIMITS = { role: 120, company: 80, recruiterName: 80, recruiterEmail: 120, message: 1000 };

  /**
   * Refuse a request the candidate cannot take, before any form is shown.
   *
   * :param cv: The candidate's CV.
   * :param request: {role, start?}.
   * :return: A reason, or "" when the request can go ahead.
   */
  static requestProblem(cv, request) {
    if (!cv.contactEmail) {
      return cv.sample
        ? `${cv.name} is a fictional sample candidate, so there is no one to email. Try the request on a real AgentCV.`
        : `${cv.name} has not published a contact email on this AgentCV.`;
    }
    const role = String(request.role || "").trim();
    if (!role) {
      return "Name the role the interview is for.";
    }
    if (role.length > InterviewEmail.LIMITS.role) {
      return `Keep the role under ${InterviewEmail.LIMITS.role} characters.`;
    }
    if (request.start && !isIsoDate(request.start)) {
      return "Give the proposed start date as YYYY-MM-DD, or leave it out.";
    }
    return "";
  }

  /**
   * Check the details the recruiter typed.
   *
   * :param details: {recruiterName, recruiterEmail, company, message}.
   * :return: Errors by field name; empty when everything is fine.
   */
  static detailErrors(details) {
    const errors = {};
    const name = String(details.recruiterName || "").trim();
    const email = String(details.recruiterEmail || "").trim();
    if (!name) {
      errors.recruiterName = "Type your name.";
    } else if (name.length > InterviewEmail.LIMITS.recruiterName) {
      errors.recruiterName = `Keep your name under ${InterviewEmail.LIMITS.recruiterName} characters.`;
    }
    if (!email) {
      errors.recruiterEmail = "Type your email, so the candidate can reply.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > InterviewEmail.LIMITS.recruiterEmail) {
      errors.recruiterEmail = "That email address does not look right.";
    }
    if (String(details.company || "").length > InterviewEmail.LIMITS.company) {
      errors.company = `Keep the company under ${InterviewEmail.LIMITS.company} characters.`;
    }
    if (String(details.message || "").length > InterviewEmail.LIMITS.message) {
      errors.message = `Keep the message under ${InterviewEmail.LIMITS.message} characters.`;
    }
    return errors;
  }

  /**
   * Draft the email.
   *
   * :param cv: The candidate's CV.
   * :param request: {role, start?}.
   * :param details: The recruiter's details, already checked.
   * :param via: Where the request came from, such as "this page" or another site's host.
   * :return: {reference, subject, body, mailto, summary}.
   */
  static draft(cv, request, details, via) {
    const reference = InterviewEmail.reference();
    const name = details.recruiterName.trim();
    const company = String(details.company || "").trim();
    const role = String(request.role).trim();
    const subject = `Interview request: ${role}${company ? ` at ${company}` : ""} [${reference}]`;
    const lines = [
      `Hi ${cv.name.split(" ")[0]},`,
      "",
      `I'd like to talk with you about the ${role} role${company ? ` at ${company}` : ""}.`,
    ];
    if (request.start) {
      lines.push(`Proposed start: ${withWeekday(request.start)}.`);
    }
    if (String(details.message || "").trim()) {
      lines.push("", details.message.trim());
    }
    lines.push(
      "",
      `Best,`,
      `${name}${company ? `, ${company}` : ""}`,
      details.recruiterEmail.trim(),
      "",
      `Sent from your AgentCV (${via}), reference ${reference}.`,
    );
    const body = lines.join("\n");
    const mailto = `mailto:${encodeURIComponent(cv.contactEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return {
      reference,
      subject,
      body,
      mailto,
      summary: `Interview request for ${role}${request.start ? ` starting ${request.start}` : ""}, drafted to ${cv.name} in the recruiter's own email app.`,
    };
  }

  /** A short reference such as AGCV-7KQ2, so both sides can find the email. */
  static reference() {
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    return `AGCV-${[...bytes].map((b) => letters[b % letters.length]).join("")}`;
  }
}
