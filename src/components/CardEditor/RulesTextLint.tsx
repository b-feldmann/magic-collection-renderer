import React, { useId, useRef } from 'react';
import { Button } from 'antd';
import BulbOutlined from '@ant-design/icons/BulbOutlined';
import WarningOutlined from '@ant-design/icons/WarningOutlined';
import { diffWords } from '../../utils/lineDiff';
import { RulesTextLintIssue } from '../../utils/rulesTextLint';
import { getTrollMessage } from '../../utils/trollHints';
import { useTrollMode } from '../../utils/useTrollMode';
import styles from './RulesTextLint.module.scss';

interface RulesTextLintProps {
  issues: RulesTextLintIssue[];
  onFix: (issue: RulesTextLintIssue) => void;
  // Creates the token card a "token-card" hint asks for. Without it, the hint has no button.
  onCreateToken?: (issue: RulesTextLintIssue) => void;
  // The key of the hint whose token card is being created.
  creatingTokenKey?: string;
}

const SEVERITY_LABEL = { warning: 'Warning', suggestion: 'Suggestion' } as const;

const FIELD_FIX_NAME = { cardSubTypes: 'Subtypes' } as const;

/** The line (or field) as the fix leaves it, with the changed words marked. */
const FixPreview = ({ issue }: { issue: RulesTextLintIssue }): React.JSX.Element | null => {
  if (issue.fix && issue.text !== undefined) {
    return (
      <p className={styles.preview}>
        After fix:{' '}
        <q className={styles.excerpt}>
          {diffWords(issue.text, issue.fix.line).map((part, index) => {
            if (part.type === 'added') {
              return (
                <ins key={index} className={styles.added}>
                  <span className={styles.visuallyHidden}>added: </span>
                  {part.text}
                </ins>
              );
            }
            if (part.type === 'removed') {
              return (
                <del key={index} className={styles.removed}>
                  <span className={styles.visuallyHidden}>removed: </span>
                  {part.text}
                </del>
              );
            }
            return <React.Fragment key={index}>{part.text}</React.Fragment>;
          })}
        </q>
      </p>
    );
  }
  if (issue.fieldFix) {
    return (
      <p className={styles.preview}>
        {FIELD_FIX_NAME[issue.fieldFix.field]} after fix:{' '}
        <q className={styles.excerpt}>{issue.fieldFix.value}</q>
      </p>
    );
  }
  return null;
};

/**
 * Templating hints for one rules text field, shown below it, with one-click fixes. All issues
 * belong to the same field.
 */
const RulesTextLint = ({
  issues,
  onFix,
  onCreateToken,
  creatingTokenKey,
}: RulesTextLintProps): React.JSX.Element | null => {
  const [trollMode] = useTrollMode();
  const idPrefix = useId();
  const summaryRef = useRef<HTMLElement>(null);

  if (!issues.length) return null;

  const warnings = issues.filter(issue => issue.severity === 'warning').length;

  const fix = (issue: RulesTextLintIssue) => {
    onFix(issue);
    // The fixed issue and its button disappear; keep focus in the panel.
    summaryRef.current?.focus();
  };

  return (
    <details
      className={styles.lint}
      open
      aria-label={`Templating hints for ${issues[0].fieldName}`}
    >
      <summary ref={summaryRef} className={styles.summary}>
        <span className={styles.title}>Templating hints</span>
        <span className={styles.count}>
          {issues.length}
          {warnings > 0 && (
            <span className={styles.visuallyHidden}>, {warnings} with warnings</span>
          )}
        </span>
      </summary>
      <ul className={styles.list}>
        {issues.map(issue => {
          const messageId = `${idPrefix}-${issue.key}`;
          return (
            <li key={issue.key} className={styles.issue} data-severity={issue.severity}>
              <span className={styles.icon} role="img" aria-label={SEVERITY_LABEL[issue.severity]}>
                {issue.severity === 'warning' ? <WarningOutlined /> : <BulbOutlined />}
              </span>
              <div className={styles.body}>
                <p id={messageId} className={styles.message}>
                  {trollMode ? getTrollMessage(issue) : issue.message}
                </p>
                {/* Hints about the whole field (an Aura without Enchant line) have no line. */}
                {issue.line !== undefined && (
                  <p className={styles.location}>
                    Line {issue.line + 1}: <q className={styles.excerpt}>{issue.text}</q>
                  </p>
                )}
                <FixPreview issue={issue} />
              </div>
              {(issue.fix || issue.fieldFix) && (
                <Button
                  size="small"
                  className={styles.fixButton}
                  aria-describedby={messageId}
                  onClick={() => fix(issue)}
                >
                  {(issue.fix ?? issue.fieldFix)!.label}
                </Button>
              )}
              {issue.missingToken && onCreateToken && (
                <Button
                  size="small"
                  className={styles.fixButton}
                  aria-describedby={messageId}
                  loading={creatingTokenKey === issue.key}
                  disabled={creatingTokenKey !== undefined && creatingTokenKey !== issue.key}
                  onClick={() => onCreateToken(issue)}
                >
                  Create token card
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
};

export default RulesTextLint;
