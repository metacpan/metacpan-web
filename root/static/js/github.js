'use strict';
const { Popover } = require('bootstrap');
const Mousetrap = require('mousetrap');
const relatizeDate = require('./relatize_date.js');

// Popup HTML is built from untrusted GitHub API data, in text and quoted attributes.
const escapeHtml = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Only http(s) values become links, so e.g. javascript: stays inert text.
const linkIfHttp = v => (/^https?:\/\//i.test(v)
    ? '<a href="' + escapeHtml(v) + '">' + escapeHtml(v) + '</a>'
    : escapeHtml(v));

const getJson = async (url) => {
    const response = await fetch(url);
    const data = await response.json().catch(() => {
        throw new Error('An error occurred');
    });
    if (!response.ok) {
        throw new Error(data.message || 'An error occurred');
    }
    return data;
};

// TODO: In some cases there are separate web/clone urls, but they resolve
// to the same github repo.  If you mouse over both the requests are made
// twice.  It would be nice to share the responses between both.

class GitHubUrl {
    item;
    href;

    constructor(item) {
        this.item = item;
        this.href = item.href;
    }

    static match(el) {
        if (!el) return;

        return el.href.indexOf('github') >= 0;
    }

    githubApiUrl = 'https://api.github.com';
    githubUrl = 'https://github.com';

    config = {
        issues: {
            pattern:     /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/issues\/?$/,
            prepareData: async function (data) {
                // we need additionally the repo info
                return {
                    issues: data,
                    repo:   await getJson(this.url.replace('/issues', '')),
                };
            },
            render: function (data) {
                if (data.issues.length === 0) {
                    return 'There are currently no open issues.';
                }

                var issues_text = 'Last 15 Issues';
                if (data.issues.length <= 15) {
                    issues_text = 'Issues';
                }

                var result = '<table>'
                  + '  <tr><th>Open <a href="' + escapeHtml(data.repo.html_url) + '/issues">Issues</a>:</th><td>' + escapeHtml(data.repo.open_issues) + '</td></tr>'
                  + '  <tr><th>' + issues_text + ':</th><td><table>';

                for (const issue of data.issues) {
                    result += '<tr><td><span class="relatize">' + escapeHtml(issue.created_at) + '</span></td><td><a href="' + escapeHtml(issue.html_url) + '">' + escapeHtml(issue.title) + '</a></td></tr>';
                }

                return result + '</table></td></tr></table>';
            },
            url: function (result) {
                return this.githubApiUrl + '/repos/' + result[1] + '/' + result[2] + '/issues?per_page=15';
            },
            // Release info
        },

        // Release info
        repo: {
            // NOTE: Not allowing dots in the repo name might be too restrictive.
            pattern:      /^(?:(?:git|https?):\/\/)?(?:www\.)?github\.com[/:]([^/]+)\/([^/.]+)(?:\/(tree(?:\/master)?)?|\.git)*$/,
            normalizeUrl: function (match) {
                // Old releases might have old github urls ("/$user/$repo/tree").
                // Since github doesn't honor those anymore, fix the link.
                // A url like ".../tree/master" still seems to work, though.
                if (match[3] === 'tree') {
                    this.item.href = this.href.replace(/\/tree$/, '');
                }
            },
            render: function (data) {
                return '<table>'

                  + (data.description
                      ? '  <tr><th>Description:</th><td>' + escapeHtml(data.description) + '</td></tr>'
                      : '')

                    + (data.homepage
                        ? '  <tr><th>Homepage:</th><td>' + linkIfHttp(data.homepage) + '</td></tr>'
                        : '')

                // with v3 api the number under 'watchers' is actually the number of stargazers
                // in the v4 api this will be corrected. see https://github.com/metacpan/metacpan-web/issues/975
                      + '  <tr><th>Stars:</th><td><a href="' + escapeHtml(data.html_url) + '/stargazers">' + escapeHtml(data.watchers) + '</a></td></tr>'
                      + '  <tr><th>Forks:</th><td><a href="' + escapeHtml(data.html_url) + '/network">' + escapeHtml(data.forks) + '</a></td></tr>'

                      + (data.has_issues
                          ? '  <tr><th>Open Issues: </th><td><a href="' + escapeHtml(data.html_url) + '/issues">' + escapeHtml(data.open_issues) + '</a></td></tr>'
                          : '')

                        + '  <tr><th>Pull Requests:</th><td><a href="' + escapeHtml(data.html_url) + '/pulls">' + escapeHtml(data.html_url) + '/pulls' + '</a></td></tr>'
                        + '  <tr><th>Clone URL:</th><td><a href="' + escapeHtml(data.clone_url) + '">' + escapeHtml(data.clone_url) + '</a></td></tr>'
                        + '  <tr><th>GitHub URL:</th><td><a href="' + escapeHtml(data.html_url) + '">' + escapeHtml(data.html_url) + '</a></td></tr>'
                        + '  <tr><th>SSH URL:</th><td><a href="' + escapeHtml(data.ssh_url.replace(/^(\w+@)?([^:/]+):/, 'ssh://$1$2/')) + '">' + escapeHtml(data.ssh_url) + '</a></td></tr>'
                        + '  <tr><th>Last Commit:</th><td><span class="relatize">' + escapeHtml(data.pushed_at) + '</span></td></tr>'
                        + '</table>';
            },
            url: function (result) {
                return this.githubApiUrl + '/repos/' + result[1] + '/' + result[2];
            },
        },

        // Author profiles
        user: {
            pattern: /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/]+)\/?$/,
            render:  function (data) {
                return '<table>'
                  + (data.name
                      ? '  <tr><th>Name:</th><td>' + escapeHtml(data.name) + '</td></tr>'
                      : '')

                    + (data.email
                        ? '  <tr><th>Email:</th><td><a href="mailto:' + escapeHtml(data.email) + '">' + escapeHtml(data.email) + '</a></td></tr>'
                        : '')

                      + (data.blog
                          ? '  <tr><th>Website/Blog:</th><td>' + linkIfHttp(data.blog) + '</td></tr>'
                          : '')

                        + (data.company
                            ? '  <tr><th>Company:</th><td>' + escapeHtml(data.company) + '</td></tr>'
                            : '')

                          + (data.location
                              ? '  <tr><th>Location:</th><td>' + escapeHtml(data.location) + '</td></tr>'
                              : '')

                            + '  <tr><th>Member Since:</th><td><span class="relatize">' + escapeHtml(data.created_at) + '</span></td></tr>'
                            + '  <tr><th><a href="' + escapeHtml(data.html_url) + '?tab=followers">Followers</a>:</th><td>' + escapeHtml(data.followers) + '</td></tr>'
                            + '  <tr><th><a href="' + escapeHtml(data.html_url) + '?tab=following">Following</a>:</th><td>' + escapeHtml(data.following) + '</td></tr>'
                            + '  <tr><th><a href="' + escapeHtml(data.html_url) + '?tab=repositories">Public Repos</a>:</th><td>' + escapeHtml(data.public_repos) + '</td></tr>'
                            + '</table>';
            },
            url: function (result) {
                return this.githubApiUrl + '/users/' + result[1];
            },
        },
    };

    createPopup() {
        if (!this.parseUrl()) {
            return;
        }

        const link = this.item;
        const popover = new Popover(link, {
            html:        true,
            trigger:     'manual',
            placement:   'right',
            animation:   false,
            title:       'GitHub Info',
            content:     '<i class="fa fa-spinner fa-spin"></i>',
            customClass: 'popover-github',
            // A fresh object, as Default.allowList is shared with every site tooltip;
            // tbody because the sanitizer's parser adds it and drops unlisted elements whole.
            allowList:   { ...Popover.Default.allowList, table: [], tbody: [], tr: [], th: [], td: [] },
        });
        let shown = false;
        // setContent on an open popover re-shows it without resetting Bootstrap's
        // hover state, which then hides it; hide() first resets that state.
        const setBody = (html) => {
            popover.hide();
            popover.setContent({ '.popover-body': html });
            if (shown) popover.show();
        };

        let fetched = false;
        let hideTimer;

        const show = () => {
            clearTimeout(hideTimer);
            if (shown) return;
            shown = true;
            popover.show();
            if (fetched) return;
            fetched = true;
            getJson(this.url)
                .then(data => this.prepareData(data))
                .then(data => setBody(this.render(data)))
                .catch(e => setBody('<i>' + escapeHtml(e.message) + '</i>'));
        };
        const hideNow = () => {
            clearTimeout(hideTimer);
            shown = false;
            popover.hide();
        };
        // The delay lets the pointer cross from the link into the popup to use its links.
        const hide = () => {
            clearTimeout(hideTimer);
            hideTimer = setTimeout(hideNow, 150);
        };

        link.addEventListener('mouseenter', show);
        link.addEventListener('focus', show);
        link.addEventListener('mouseleave', hide);
        link.addEventListener('blur', hide);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && shown) hideNow();
        });

        // Bootstrap builds a fresh tip element on every show.
        link.addEventListener('inserted.bs.popover', () => {
            relatizeDate(popover.tip.querySelectorAll('.relatize'));
            popover.tip.addEventListener('mouseenter', show);
            popover.tip.addEventListener('mouseleave', hide);
        });
    }

    // This loops over the keys/values found in this.config and
    // executes the regular expression pattern found there
    // against the href attribute. If any of the regular
    // expressions matches, it will return true and stop
    // executing any other regular expressions.
    parseUrl() {
        for (const type in this.config) {
            const config = this.config[type];
            const result = config.pattern.exec(this.href);
            if (result) {
                if (config.normalizeUrl) {
                    config.normalizeUrl.call(this, result);
                }
                this.url = config.url.call(this, result);
                this.type = type;
                return true;
            }
        }
        return false;
    }

    prepareData(data) {
        const prepare = this.config[this.type].prepareData;
        return prepare ? prepare.call(this, data) : data;
    }

    render(data) {
        try {
            return this.config[this.type].render.call(this, data);
        }
        catch {
            // Don't let the spinner spin forever.
            return '<i>Error</i>';
        }
    }
}

for (const link of document.querySelectorAll('.nav-list a:not(.nopopup)')) {
    if (GitHubUrl.match(link)) {
        (new GitHubUrl(link)).createPopup();
    }
}

const repository = document.querySelector('a[data-keyboard-shortcut="g r"]');

if (GitHubUrl.match(repository)) {
    Mousetrap.bind('g p', () => {
        // we haven't hit the github api at this point, so we cheat for the url
        const pull_request_url = repository.href + '/pulls';
        window.location = pull_request_url;
    });
}
